"""Attach venue profiles without changing existing inventory or assigned seats."""
from alembic import op
import sqlalchemy as sa

revision = "71afe412dac9"
down_revision = "e329db12af20"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("venues", sa.Column("profile_slug", sa.String(), nullable=True))
    op.create_index("ix_venues_profile_slug", "venues", ["profile_slug"], unique=True)
    op.add_column("enclosures", sa.Column("seat_blocks", sa.JSON(), nullable=True))
    # Only claim an unambiguous reference seed. Custom and unnamed stands remain bookable.
    op.execute("""
        WITH reference AS (
            SELECT v.id FROM venues v
            WHERE v.name = 'Gaddafi Stadium' AND v.city = 'Lahore'
              AND EXISTS (SELECT 1 FROM enclosures e WHERE e.venue_id = v.id AND e.code = 'main-pavilion')
        )
        UPDATE venues SET profile_slug = 'gaddafi-lahore'
        WHERE id IN (SELECT id FROM reference) AND (SELECT count(*) FROM reference) = 1
    """)
    # Refresh any previously published day snapshot containing a cross-venue inventory row.
    op.execute("""
        INSERT INTO pcb_outbox(kind, entity)
        SELECT DISTINCT 'day', d.id FROM event_days d
        JOIN events ev ON ev.id = d.event_id JOIN inventory i ON i.event_day_id = d.id
        JOIN enclosures enc ON enc.id = i.enclosure_id WHERE enc.venue_id <> ev.venue_id
    """)


def downgrade():
    op.drop_column("enclosures", "seat_blocks")
    op.drop_index("ix_venues_profile_slug", table_name="venues")
    op.drop_column("venues", "profile_slug")
