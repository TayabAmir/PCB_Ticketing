"""Validated, version-controlled stadium profiles. Inventory is materialized per match day."""
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .models import Enclosure, Gate, Venue

Slug = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
SeatCode = Annotated[str, Field(pattern=r"^[A-Z0-9]+$")]
Positive = Annotated[int, Field(gt=0)]
Name = Annotated[str, Field(min_length=1)]


class ProfileModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Arc(ProfileModel):
    a0: float = Field(ge=0, lt=360)
    a1: float

    @model_validator(mode="after")
    def valid_span(self):
        if not self.a0 < self.a1 < self.a0 + 360:
            raise ValueError("Arc must span less than one clockwise revolution")
        return self


class StandArc(Arc):
    thin: bool = False


class Entrance(Arc):
    gate: Positive
    name: Name


class Annotation(Arc):
    name: Name
    band: Literal["gallery", "outer"]


class Category(ProfileModel):
    label: Name
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class Block(ProfileModel):
    code: SeatCode
    tier: int = Field(ge=0)
    col: int = Field(ge=0)
    rows: dict[SeatCode, Positive] = Field(min_length=1)


class Stand(ProfileModel):
    code: Slug
    name: Name
    category: Slug
    gate: Optional[Positive] = None
    capacity: Positive
    price_pkr: int = Field(ge=0)
    arc: Optional[StandArc] = None
    blocks: Optional[list[Block]] = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def valid_seats(self):
        if self.blocks:
            if len({b.code for b in self.blocks}) != len(self.blocks):
                raise ValueError("Duplicate block code")
            if len({(b.tier, b.col) for b in self.blocks}) != len(self.blocks):
                raise ValueError("Duplicate block position")
            if sum(sum(b.rows.values()) for b in self.blocks) != self.capacity:
                raise ValueError("Row seat counts must add up to enclosure capacity")
        return self


class VenueProfile(ProfileModel):
    slug: Slug
    name: Name
    city: Name
    categories: dict[Slug, Category]
    enclosures: list[Stand] = Field(min_length=1)
    strips: list[Entrance] = []
    annotations: list[Annotation] = []

    @model_validator(mode="after")
    def valid_enclosures(self):
        if len({s.code for s in self.enclosures}) != len(self.enclosures):
            raise ValueError("Duplicate enclosure code")
        if any(s.category not in self.categories for s in self.enclosures):
            raise ValueError("Unknown enclosure category")
        gates = {s.gate for s in self.enclosures}
        if any(strip.gate not in gates for strip in self.strips):
            raise ValueError("Entrance refers to an unknown gate")
        intervals = []
        for arc in [s.arc for s in self.enclosures if s.arc] + self.strips:
            intervals.append((arc.a0, min(arc.a1, 360)))
            if arc.a1 > 360:
                intervals.append((0, arc.a1 - 360))
        ordered = sorted(intervals)
        if any(left[1] > right[0] for left, right in zip(ordered, ordered[1:])):
            raise ValueError("Overlapping enclosure or entrance arcs")
        return self

    def stadium_map(self):
        segments = [dict(kind="stand", code=s.code, name=s.name, cat=s.category, gate=s.gate,
                         **s.arc.model_dump()) for s in self.enclosures if s.arc]
        segments.extend(dict(kind="strip", **s.model_dump()) for s in self.strips)
        return {"slug": self.slug, "categories": self.categories, "annotations": self.annotations,
                "segments": sorted(segments, key=lambda s: s["a0"])}


@lru_cache(maxsize=1)
def profiles():
    result = {}
    for path in sorted(Path(__file__).with_name("venue_profiles").glob("*.json")):
        profile = VenueProfile.model_validate_json(path.read_text())
        if profile.slug != path.stem:
            raise ValueError(f"{path.name} must match profile slug {profile.slug}")
        result[profile.slug] = profile
    return result


def create_from_profile(db, profile):
    venue = Venue(profile_slug=profile.slug, name=profile.name, city=profile.city)
    db.add(venue)
    db.flush()
    for stand in profile.enclosures:
        venue.enclosures.append(Enclosure(code=stand.code, name=stand.name, category=stand.category,
                                          capacity=stand.capacity, gate_number=stand.gate,
                                          seat_blocks=[b.model_dump() for b in stand.blocks] if stand.blocks else None))
    for number in sorted({s.gate for s in profile.enclosures if s.gate}):
        db.add(Gate(venue_id=venue.id, number=number, name=f"Gate {number}"))
    db.flush()
    return venue
