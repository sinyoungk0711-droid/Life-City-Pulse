"""Local reader accounts. Editorial credentials are managed independently."""
import hashlib
import secrets
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Response
from pydantic import BaseModel, StringConstraints
from pymysql.err import IntegrityError

from .db import database

router = APIRouter(prefix="/api/account", tags=["독자 계정"])
COOKIE = "lcp_reader"
Username = Annotated[str, StringConstraints(pattern=r"^[a-z0-9_]{3,32}$")]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]


class Login(BaseModel):
    username: Username
    password: Password


class Signup(Login):
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class Reader(BaseModel):
    username: str
    display_name: str


def password_digest(password, salt):
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)


def token_digest(token):
    return hashlib.sha256(token.encode("utf-8")).digest()


def registration_open(cursor):
    cursor.execute("SELECT value FROM platform_setting WHERE name='registration_open'")
    setting = cursor.fetchone()
    return setting is None or setting["value"] == "1"


@router.post("/signup", status_code=201, response_model=Reader, summary="로컬 독자 계정 만들기")
def signup(body: Signup, response: Response):
    response.headers["Cache-Control"] = "no-store"
    salt = secrets.token_bytes(16)
    try:
        with database(write=True) as cursor:
            if not registration_open(cursor):
                raise HTTPException(403, "현재 독자 회원가입이 닫혀 있습니다.")
            cursor.execute(
                "INSERT INTO reader_account (username,display_name,salt,password_digest) VALUES (%s,%s,%s,%s)",
                (body.username, body.display_name, salt, password_digest(body.password, salt)),
            )
    except IntegrityError as error:
        raise HTTPException(409, "이미 사용 중인 아이디입니다.") from error
    return Reader(username=body.username, display_name=body.display_name)


@router.post("/login", response_model=Reader, summary="독자 로그인")
def login(body: Login, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with database(write=True) as cursor:
        cursor.execute(
            "SELECT username,display_name,salt,password_digest FROM reader_account WHERE username=%s",
            (body.username,),
        )
        row = cursor.fetchone()
        supplied = password_digest(body.password, row["salt"] if row else bytes(16))
        expected = row["password_digest"] if row else bytes(32)
        if not secrets.compare_digest(supplied, expected) or row is None:
            raise HTTPException(401, "아이디 또는 비밀번호를 확인하세요.")
        token = secrets.token_urlsafe(32)
        cursor.execute("DELETE FROM reader_session WHERE expires_at <= UTC_TIMESTAMP()")
        cursor.execute(
            """INSERT INTO reader_session(token_digest,username,expires_at)
               VALUES (%s,%s,UTC_TIMESTAMP() + INTERVAL 8 HOUR)""", (token_digest(token), row["username"]),
        )
    response.set_cookie(COOKIE, token, max_age=28800, httponly=True, samesite="strict")
    return row


@router.get("/session", response_model=Reader | None, summary="독자 로그인 상태")
def session(response: Response, lcp_reader: Annotated[str | None, Cookie(max_length=128)] = None):
    response.headers["Cache-Control"] = "no-store"
    if not lcp_reader:
        return None
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT r.username,r.display_name FROM reader_account r JOIN reader_session s USING (username)
               WHERE s.token_digest=%s AND s.expires_at>UTC_TIMESTAMP()""", (token_digest(lcp_reader),),
        )
        return cursor.fetchone()


@router.post("/logout", status_code=204, summary="독자 로그아웃")
def logout(lcp_reader: Annotated[str | None, Cookie(max_length=128)] = None):
    if lcp_reader:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM reader_session WHERE token_digest=%s", (token_digest(lcp_reader),))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, httponly=True, samesite="strict")
    return response
