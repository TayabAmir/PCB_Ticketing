"""Transactional change feed for the ticket catalog and customer order history."""
from alembic import op

revision = "c019bf214b7e"
down_revision = "b7c8d9e0f1a2"
branch_labels = depends_on = None

# Values are SQL expressions evaluated against the changed row (r).
SOURCES = {
    "events": """
        select 'event', r.id
        union all select 'day', id from event_days where event_id = r.id
        union all select 'booking', bi.booking_id from booking_items bi
        join inventory i on i.id = bi.inventory_id join event_days d on d.id = i.event_day_id
        where d.event_id = r.id""",
    "event_days": """
        select 'day', r.id union all select 'event', r.event_id
        union all select 'booking', bi.booking_id from booking_items bi join inventory i on i.id = bi.inventory_id
        where i.event_day_id = r.id""",
    "inventory": "select 'day', r.event_day_id",
    "bookings": "select 'booking', r.id",
    "booking_items": "select 'booking', r.booking_id",
    "seat_holds": "select 'booking', r.booking_id",
    "venues": """
        select 'event', id from events where venue_id = r.id
        union all select 'booking', bi.booking_id from booking_items bi join inventory i on i.id = bi.inventory_id
        join event_days d on d.id = i.event_day_id join events e on e.id = d.event_id where e.venue_id = r.id""",
    "enclosures": """
        select 'day', event_day_id from inventory where enclosure_id = r.id
        union all select 'booking', bi.booking_id from booking_items bi join inventory i on i.id = bi.inventory_id
        where i.enclosure_id = r.id""",
}


def upgrade():
    op.execute("create sequence pcb_snapshot_version")
    op.execute("""create table pcb_outbox (
        seq bigserial primary key, kind text not null, entity text not null)""")
    op.execute("create index pcb_outbox_entity on pcb_outbox(kind, entity, seq)")
    for table, query in SOURCES.items():
        op.execute(f"""create function pcb_dirty_{table}() returns trigger language plpgsql as $$
        declare r {table}%rowtype;
        begin
            if TG_OP = 'DELETE' then r := OLD; else r := NEW; end if;
            insert into pcb_outbox(kind, entity) {query};
            return null;
        end $$""")
        op.execute(f"""create trigger pcb_changed after insert or update or delete on {table}
            for each row execute function pcb_dirty_{table}()""")
    for kind, table in [("event", "events"), ("day", "event_days"), ("booking", "bookings")]:
        op.execute(f"insert into pcb_outbox(kind, entity) select '{kind}', id from {table}")


def downgrade():
    for table in SOURCES:
        op.execute(f"drop trigger pcb_changed on {table}")
        op.execute(f"drop function pcb_dirty_{table}()")
    op.execute("drop table pcb_outbox")
    op.execute("drop sequence pcb_snapshot_version")
