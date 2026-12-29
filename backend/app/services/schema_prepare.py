"""Explicit schema maintenance; production web workers only verify, never run DDL."""
import argparse
from importlib import import_module
from pathlib import Path
from pkgutil import iter_modules

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect

from app.models.base import Base

def model_metadata():
    import app.models as models
    for module in iter_modules(models.__path__):
        import_module("app.models." + module.name)
    return Base.metadata

def migration_config():
    root=Path(__file__).resolve().parents[2]
    cfg=Config(str(root/"alembic.ini"))
    cfg.set_main_option("script_location",str(root/"alembic"))
    return cfg

def assert_schema(engine, *, check_revision=True):
    meta=model_metadata()
    with engine.connect() as conn:
        inspector=inspect(conn)
        present=set(inspector.get_table_names())
        missing=[]
        for name,table in meta.tables.items():
            if name not in present:
                missing.append(name)
                continue
            cols={column["name"] for column in inspector.get_columns(name)}
            missing.extend(f"{name}.{column.name}" for column in table.columns if column.name not in cols)
            pk=set(inspector.get_pk_constraint(name)["constrained_columns"] or [])
            if pk!={column.name for column in table.primary_key.columns}:
                missing.append(f"{name}.PRIMARY_KEY")
        if missing:
            raise RuntimeError("Schema not ready; run explicit schema maintenance: "+", ".join(missing))
        if check_revision:
            head=ScriptDirectory.from_config(migration_config()).get_current_head()
            if MigrationContext.configure(conn).get_current_revision()!=head:
                raise RuntimeError("Schema revision not ready; run explicit schema maintenance")

def bootstrap_empty(engine):
    if inspect(engine).get_table_names():
        raise RuntimeError("Database is not empty; bootstrap refused")
    model_metadata().create_all(engine)
    assert_schema(engine,check_revision=False)
    with engine.begin() as conn:
        MigrationContext.configure(conn).stamp(ScriptDirectory.from_config(migration_config()),"head")
    assert_schema(engine)

def adopt_verified_existing(engine):
    # Explicit operator choice for an unversioned, already-current legacy DB.
    # Never silently stamp an incomplete or previously versioned database.
    with engine.connect() as conn:
        if MigrationContext.configure(conn).get_current_revision():
            raise RuntimeError("Database already has Alembic revision")
    assert_schema(engine,check_revision=False)
    with engine.begin() as conn:
        MigrationContext.configure(conn).stamp(ScriptDirectory.from_config(migration_config()),"head")
    assert_schema(engine)

def upgrade_existing(engine):
    with engine.connect() as conn:
        if not MigrationContext.configure(conn).get_current_revision():
            raise RuntimeError("Existing schema has no Alembic revision; automatic stamp refused")
    cfg=migration_config()
    with engine.begin() as conn:
        cfg.attributes["connection"]=conn
        command.upgrade(cfg,"head")
    assert_schema(engine)

def main():
    from app.core.database import engine
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--bootstrap-empty",action="store_true")
    mode.add_argument("--upgrade",action="store_true")
    mode.add_argument("--adopt-verified-existing",action="store_true")
    mode.add_argument("--check",action="store_true")
    args=parser.parse_args()
    if args.bootstrap_empty:bootstrap_empty(engine)
    elif args.upgrade:upgrade_existing(engine)
    elif args.adopt_verified_existing:adopt_verified_existing(engine)
    else:assert_schema(engine)
    print("Schema ready")
if __name__=="__main__": main()
