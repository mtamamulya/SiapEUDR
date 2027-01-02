"""User provisioning and opaque, cooperative-scoped API sessions."""

import argparse
from datetime import timedelta
from getpass import getpass
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pydantic import BaseModel, StringConstraints

from api.database import Settings, database, failure, initialize_database, open_client, utc_now


router = APIRouter(tags=["Sesi"])
bearer = HTTPBearer(auto_error=False, scheme_name="SessionToken")
passwords = PasswordHash.recommended()
DUMMY_HASH = passwords.hash(token_urlsafe(32))
SESSION_DURATION = timedelta(hours=8)
Role = Literal["MANAGER", "FIELD"]
UserCode = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_.-]{1,64}$")]


class SessionInput(BaseModel):
    coop_code: UserCode
    username: UserCode
    password: Annotated[str, StringConstraints(min_length=1, max_length=256)]


class SessionOutput(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


class UserOutput(BaseModel):
    is_demo: bool
    id: str
    coop_id: str
    coop_code: str
    username: str
    role: Role


def create_user(db, data: SessionInput, role: Role):
    if len(data.password) < 12:
        raise ValueError("Kata sandi minimal 12 karakter.")
    now = utc_now()
    coop = db.coops.find_one_and_update(
        {"code": data.coop_code}, {"$setOnInsert": {"created_at": now, "version": 1}},
        upsert=True, return_document=True,
    )
    return db.users.insert_one({"coop_id": coop["_id"], "coop_code": data.coop_code,
                                "username": data.username, "role": role, "active": True,
                                "password_hash": passwords.hash(data.password),
                                "created_at": now, "version": 1}).inserted_id


def _unauthorized():
    return HTTPException(401, "Sesi atau kredensial tidak valid.", headers={"WWW-Authenticate": "Bearer"})


def _token_digest(token):
    return sha256(token.encode("utf-8")).hexdigest()


@router.post("/session", response_model=SessionOutput)
def start_session(data: SessionInput, response: Response, db=Depends(database)):
    coop = db.coops.find_one({"code": data.coop_code})
    user = db.users.find_one({"coop_id": coop["_id"], "username": data.username, "active": True}) if coop else None
    valid = passwords.verify(data.password, user["password_hash"] if user else DUMMY_HASH)
    if not user or not valid:
        raise _unauthorized()
    token = token_urlsafe(32)
    now = utc_now()
    db.sessions.insert_one({"token_digest": _token_digest(token), "user_id": user["_id"],
                            "coop_id": user["coop_id"], "created_at": now, "expires_at": now + SESSION_DURATION})
    response.headers["Cache-Control"] = "no-store"
    return {"access_token": token, "expires_in": int(SESSION_DURATION.total_seconds())}


def current_user(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
                 db=Depends(database)):
    if credentials is None or len(credentials.credentials) > 128:
        raise _unauthorized()
    session = db.sessions.find_one({"token_digest": _token_digest(credentials.credentials),
                                    "expires_at": {"$gt": utc_now()}})
    if not session:
        raise _unauthorized()
    user = db.users.find_one({"_id": session["user_id"], "coop_id": session["coop_id"], "active": True},
                             {"password_hash": 0})
    if not user:
        raise _unauthorized()
    return {**user, "session_id": session["_id"]}


User = Annotated[dict, Depends(current_user)]


def require_manager(user: User):
    if user["role"] != "MANAGER":
        raise failure(403, "MANAGER_REQUIRED", "Aksi ini memerlukan peran MANAGER.")
    return user


Manager = Annotated[dict, Depends(require_manager)]


@router.get("/me", response_model=UserOutput)
def me(user: User, request: Request):
    return {"id": str(user["_id"]), "coop_id": str(user["coop_id"]), "coop_code": user["coop_code"],
            "username": user["username"], "role": user["role"],
            "is_demo": request.app.state.settings.demo_mode}


@router.delete("/session", status_code=204)
def end_session(user: User, db=Depends(database)):
    db.sessions.delete_one({"_id": user["session_id"], "coop_id": user["coop_id"]})


def main():
    parser = argparse.ArgumentParser(description="Buat pengguna lokal SiapEUDR.")
    parser.add_argument("--coop", required=True)
    parser.add_argument("--username", required=True)
    parser.add_argument("--role", choices=("MANAGER", "FIELD"), required=True)
    args = parser.parse_args()
    password = getpass("Kata sandi pengguna: ")
    if password != getpass("Ulangi kata sandi: "):
        parser.error("Kata sandi berbeda.")
    settings = Settings.from_env()
    with open_client(settings) as client:
        db = client[settings.database_name]
        initialize_database(db)
        create_user(db, SessionInput(coop_code=args.coop, username=args.username, password=password), args.role)
    print("Pengguna dibuat.")


if __name__ == "__main__":
    main()
