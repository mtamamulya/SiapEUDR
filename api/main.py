"""FastAPI application factory for SiapEUDR."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pymongo.errors import ConnectionFailure

from api import orders, sessions, stock, tasks, workflow
from api.database import Settings, initialize_database, open_client


def create_app(settings=None):
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app):
        with open_client(settings) as client:
            app.state.database = client[settings.database_name]
            initialize_database(app.state.database)
            yield

    app = FastAPI(title="SiapEUDR", version="0.3.0", lifespan=lifespan)
    app.state.settings = settings
    app.include_router(sessions.router, prefix="/v1")
    app.include_router(stock.router, prefix="/v1")
    app.include_router(orders.router, prefix="/v1")
    app.include_router(workflow.router, prefix="/v1")
    app.include_router(tasks.router, prefix="/v1")

    @app.exception_handler(ConnectionFailure)
    async def database_unavailable(request: Request, error: ConnectionFailure):
        return JSONResponse(status_code=503, content={"detail": {"code": "DATABASE_UNAVAILABLE",
                                                                "message": "Layanan database sedang tertunda."}})

    return app
