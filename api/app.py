"""ASGI entry point: uvicorn api.app:app"""
from .main import create_app

app = create_app()
