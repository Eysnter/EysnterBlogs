"""Former API router entrypoint.

The old independently assembled router exposed a different authorization
boundary. All application assembly now goes through install_shared_routes.
Do not mount this module under an additional /api/v1 prefix.
"""
from app.api.v1.shared_routes import install_shared_routes

__all__ = ["install_shared_routes"]
