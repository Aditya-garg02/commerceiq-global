"""First-run account setup, password verification, and revocable browser sessions."""

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID, uuid4

from argon2 import PasswordHasher, exceptions
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.database import Settings, read_snapshot, write_workspace

router = APIRouter(prefix="/api/auth", tags=["session"])
Read = Annotated[Connection, Depends(read_snapshot)]
Write = Annotated[Connection, Depends(write_workspace, scope="function")]
SESSION_NAME = "commerceiq_session"
SESSION_SECONDS = 12 * 60 * 60
GUEST_SECONDS = 2 * 60 * 60
PASSWORDS = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
DUMMY_HASH = PASSWORDS.hash(secrets.token_urlsafe(32))
AUTH_SETTINGS = Settings()


class Credentials(BaseModel):
    model_config = {"extra": "forbid"}
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.strip().casefold()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Enter a valid email address.")
        return value


class Account(Credentials):
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=12, max_length=128)
    role: Literal["admin", "analyst"] = "analyst"

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value):
        value = value.strip()
        if not value or not value.isprintable():
            raise ValueError("Enter a display name.")
        return value


class User(BaseModel):
    id: UUID
    email: str
    name: str
    role: Literal["admin", "analyst", "guest"]


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def session_hash(request: Request) -> str | None:
    token = request.cookies.get(SESSION_NAME, "")
    return digest(token) if re.fullmatch(r"[A-Za-z0-9_-]{43}", token) else None


def signed_in(request: Request, connection: Connection) -> User | None:
    token = session_hash(request)
    if not token:
        return None
    row = (
        connection.execute(
            text("""
        SELECT u.id, u.email, u.name, u.role FROM workspace_users u
        JOIN workspace_sessions s ON s.user_id = u.id
        WHERE s.token_hash = :token AND s.expires_at > now()
          AND (u.role <> 'guest' OR :public_demo)
    """),
            {"token": token, "public_demo": AUTH_SETTINGS.commerceiq_public_demo},
        )
        .mappings()
        .one_or_none()
    )
    return User(**row) if row else None


def require_user(request: Request, connection: Read) -> User:
    user = signed_in(request, connection)
    if user is None:
        raise HTTPException(401, "Sign in to CommerceIQ.")
    return user


SessionUser = Annotated[User, Depends(require_user)]


def has_users(connection: Connection) -> bool:
    return connection.execute(
        text("SELECT EXISTS (SELECT 1 FROM workspace_users WHERE role <> 'guest')")
    ).scalar_one()


def create_account(connection: Connection, account: Account, role: str) -> User:
    identifier = uuid4()
    row = (
        connection.execute(
            text("""
        INSERT INTO workspace_users (id, email, name, password_hash, role)
        VALUES (:id, :email, :name, :password_hash, :role)
        ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role
    """),
            {
                "id": identifier,
                "email": account.email,
                "name": account.name,
                "password_hash": PASSWORDS.hash(account.password),
                "role": role,
            },
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise HTTPException(409, "That email already has an account.")
    return User(**row)


def start_session(request: Request, response: Response, connection: Connection, user: User):
    token = secrets.token_urlsafe(32)
    previous = session_hash(request)
    if previous:
        connection.execute(
            text("DELETE FROM workspace_sessions WHERE token_hash = :token"), {"token": previous}
        )
    connection.execute(text("DELETE FROM workspace_sessions WHERE expires_at <= now()"))
    lifetime = GUEST_SECONDS if user.role == "guest" else SESSION_SECONDS
    connection.execute(
        text("""
        INSERT INTO workspace_sessions (token_hash, user_id, expires_at)
        VALUES (:token, :user_id, :expires)
    """),
        {
            "token": digest(token),
            "user_id": user.id,
            "expires": datetime.now(UTC) + timedelta(seconds=lifetime),
        },
    )
    response.set_cookie(
        SESSION_NAME,
        token,
        max_age=lifetime,
        httponly=True,
        secure=AUTH_SETTINGS.commerceiq_cookie_secure,
        samesite="lax",
        path="/",
    )


def attempt(connection: Connection, key: str) -> int:
    return connection.execute(
        text("""
        INSERT INTO workspace_login_limits (key, started_at, attempts) VALUES (:key, now(), 1)
        ON CONFLICT (key) DO UPDATE SET
            attempts = CASE WHEN workspace_login_limits.started_at < now() - interval '5 minutes'
                         THEN 1 ELSE workspace_login_limits.attempts + 1 END,
            started_at = CASE WHEN workspace_login_limits.started_at < now() - interval '5 minutes'
                         THEN now() ELSE workspace_login_limits.started_at END
        RETURNING attempts
    """),
        {"key": key},
    ).scalar_one()


@router.get("/session")
def session(request: Request, connection: Read):
    if AUTH_SETTINGS.commerceiq_public_demo:
        return {
            "user": signed_in(request, connection),
            "needs_setup": False,
            "demo_available": True,
        }
    return {"user": signed_in(request, connection), "needs_setup": not has_users(connection)}


@router.post("/setup", status_code=201)
def setup(account: Account, request: Request, response: Response, connection: Write):
    if AUTH_SETTINGS.commerceiq_public_demo:
        raise HTTPException(404, "Workspace account setup is unavailable on the public demo.")
    connection.execute(
        text("""
        SELECT pg_advisory_xact_lock(hashtext(current_schema()), 65)
    """)
    )
    if has_users(connection):
        raise HTTPException(409, "Workspace setup is already complete.")
    user = create_account(connection, account, "admin")
    start_session(request, response, connection, user)
    return {"user": user, "needs_setup": False}


@router.post("/login")
def login(credentials: Credentials, request: Request, response: Response, connection: Write):
    address = request.client.host if request.client else "local"
    ip_key, key = digest("ip:" + address), digest("login:" + address + ":" + credentials.email)
    connection.execute(
        text("DELETE FROM workspace_login_limits WHERE started_at < now() - interval '1 day'")
    )
    if attempt(connection, ip_key) > 100 or attempt(connection, key) > 8:
        return JSONResponse(
            {"detail": "Too many attempts. Try again in a few minutes."},
            status_code=429,
            headers={"Retry-After": "300"},
        )

    row = (
        connection.execute(
            text("""
        SELECT id, email, name, role, password_hash FROM workspace_users
        WHERE email = :email AND role <> 'guest'
    """),
            {"email": credentials.email},
        )
        .mappings()
        .one_or_none()
    )
    encoded = row["password_hash"] if row else DUMMY_HASH
    try:
        verified = PASSWORDS.verify(encoded, credentials.password)
    except (exceptions.VerificationError, exceptions.InvalidHashError):
        verified = False
    if not row or not verified:
        return JSONResponse({"detail": "Email or password is incorrect."}, status_code=401)

    user = User(**{key: row[key] for key in ("id", "email", "name", "role")})
    if PASSWORDS.check_needs_rehash(encoded):
        connection.execute(
            text("UPDATE workspace_users SET password_hash = :hash WHERE id = :id"),
            {"hash": PASSWORDS.hash(credentials.password), "id": user.id},
        )
    connection.execute(text("DELETE FROM workspace_login_limits WHERE key = :key"), {"key": key})
    start_session(request, response, connection, user)
    return {"user": user, "needs_setup": False}


def expired_guest_accounts(connection: Connection):
    expired = "SELECT id FROM workspace_users WHERE role = 'guest' AND created_at < now() - interval '2 hours'"
    connection.execute(text(f"DELETE FROM saved_reports WHERE owner_id IN ({expired})"))
    connection.execute(text(f"DELETE FROM report_runs WHERE owner_id IN ({expired})"))
    connection.execute(text(f"DELETE FROM workspace_users WHERE id IN ({expired})"))


@router.post("/demo")
def demo(request: Request, response: Response, connection: Write):
    if not AUTH_SETTINGS.commerceiq_public_demo:
        raise HTTPException(404, "A public demo is not enabled.")
    user = signed_in(request, connection)
    if user:
        return {"user": user, "needs_setup": False, "demo_available": True}

    connection.execute(text("SELECT pg_advisory_xact_lock(hashtext(current_schema()), 66)"))
    connection.execute(
        text("DELETE FROM workspace_login_limits WHERE started_at < now() - interval '1 day'")
    )
    address = request.client.host if request.client else "unknown"
    rate = attempt(connection, digest("demo-guest:" + address))
    expired_guest_accounts(connection)
    active = connection.scalar(text("SELECT count(*) FROM workspace_users WHERE role = 'guest'"))
    if rate > 15 or active >= 40:
        return JSONResponse(
            {"detail": "The public demo is busy. Try again in a few minutes."},
            status_code=429,
            headers={"Retry-After": "300"},
        )

    identifier = uuid4()
    user = User(
        id=identifier, email=f"{identifier}@demo.invalid", name="Demo visitor", role="guest"
    )
    connection.execute(
        text("""
        INSERT INTO workspace_users (id, email, name, password_hash, role)
        VALUES (:id, :email, :name, '!', 'guest')
        """),
        {"id": user.id, "email": user.email, "name": user.name},
    )
    start_session(request, response, connection, user)
    return {"user": user, "needs_setup": False, "demo_available": True}


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, connection: Write):
    token = session_hash(request)
    if token:
        connection.execute(
            text("DELETE FROM workspace_sessions WHERE token_hash = :token"), {"token": token}
        )
    response.delete_cookie(
        SESSION_NAME,
        path="/",
        httponly=True,
        secure=AUTH_SETTINGS.commerceiq_cookie_secure,
        samesite="lax",
    )


@router.post("/users", status_code=201)
def add_user(account: Account, user: SessionUser, connection: Write):
    if user.role != "admin":
        raise HTTPException(403, "Only workspace administrators can add accounts.")
    return create_account(connection, account, account.role)
