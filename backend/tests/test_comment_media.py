import os
import uuid
from io import BytesIO

import pytest
from fastapi import UploadFile
from sqlalchemy import select
from starlette.datastructures import Headers
from test_management_postgres import setup as setup

from app.api.collaboration import (
    CommentDelete,
    create_image_comment,
    delete_comment,
    edit_image_comment,
    list_activity,
)
from app.api.errors import ApiError
from app.api.files import DemandFileDelete, delete_file, list_files
from app.core.config import get_settings
from app.models import Comment, DemandFile, DemandUpdate, utc_now
from app.storage import LocalStorageGateway

pytestmark = pytest.mark.skipif(
    not os.environ.get("FM_MANAGEMENT_TEST_DSN"), reason="Needs disposable PostgreSQL"
)


def photo(name="captura.png", mime="image/png"):
    return UploadFile(
        file=BytesIO(b"card-media"), filename=name, headers=Headers({"content-type": mime})
    )


@pytest.mark.asyncio
async def test_image_only_comment_and_retry_share_files_and_preserve_media_after_comment_removal(
    setup, tmp_path
):
    s, card = setup, setup.cards[0]
    storage = LocalStorageGateway(
        tmp_path, "media", get_settings().token_encryption_key.get_secret_value()
    )
    key, edit_key = uuid.uuid4(), uuid.uuid4()

    async def publish():
        return await create_image_comment(
            card.id, key, [photo()], "", s.principal, s.db, get_settings(), storage
        )

    created = await publish()
    replay = await publish()
    assert created.id == replay.id == key and replay.content is None
    assert len(created.images) == 1 and replay.images == created.images
    media = list_files(card.id, s.principal, s.db)
    assert [f.id for f in media] == [created.images[0].id]
    with pytest.raises(ApiError) as conflict:
        await create_image_comment(
            s.cards[1].id, key, [photo()], "", s.principal, s.db, get_settings(), storage
        )
    assert conflict.value.status_code == 409

    async def edit():
        return await edit_image_comment(
            card.id,
            key,
            1,
            edit_key,
            [photo("nova.png")],
            "Revisado",
            s.principal,
            s.db,
            get_settings(),
            storage,
        )

    edited = await edit()
    assert edited.revision == 2 and len(edited.images) == 2
    assert (await edit()).images == edited.images
    assert len(list_files(card.id, s.principal, s.db)) == 2

    delete_file(
        card.id,
        media[0].id,
        DemandFileDelete(expectedRevision=media[0].revision),
        s.principal,
        s.db,
    )
    feed = list_activity(card.id, None, 30, s.principal, s.db, "comment")
    row = next(item for item in feed.items if item.id == key)
    assert [image.name for image in row.images] == ["nova.png"]
    delete_comment(card.id, key, CommentDelete(expectedRevision=2), s.principal, s.db)
    feed = list_activity(card.id, None, 30, s.principal, s.db, "comment")
    assert next(item for item in feed.items if item.id == key).images == []
    assert len(list_files(card.id, s.principal, s.db)) == 1


@pytest.mark.asyncio
async def test_rejected_second_image_rolls_back_comment_media_and_objects(setup, tmp_path):
    s, card = setup, setup.cards[0]
    storage = LocalStorageGateway(
        tmp_path, "media", get_settings().token_encryption_key.get_secret_value()
    )
    key = uuid.uuid4()
    with pytest.raises(ApiError):
        await create_image_comment(
            card.id,
            key,
            [photo(), photo("arquivo.txt", "text/plain")],
            "teste",
            s.principal,
            s.db,
            get_settings(),
            storage,
        )
    assert s.db.get(Comment, key) is None
    assert not list(s.db.scalars(select(DemandFile).where(DemandFile.comment_id == key)))
    assert not list(tmp_path.rglob("*.png"))


def test_filtered_activity_pages_include_every_comment_with_identical_timestamps(setup):
    s, card = setup, setup.cards[1]
    stamp = utc_now()
    comments = [
        Comment(
            demand_id=card.id, author_id=s.principal.profile.id, content=str(n), created_at=stamp
        )
        for n in range(38)
    ]
    s.db.add_all(comments)
    s.db.add_all(
        [
            DemandUpdate(
                demand_id=card.id, created_by=s.principal.profile.id, kind="TEST", summary="Evento"
            )
            for _ in range(40)
        ]
    )
    s.db.flush()
    first = list_activity(card.id, None, 30, s.principal, s.db, "comment")
    second = list_activity(
        card.id, first.next_cursor, 30, s.principal, s.db, "comment", first.next_id
    )
    assert len(first.items) == 30 and len(second.items) == 8
    assert {row.id for row in first.items + second.items} == {row.id for row in comments}
    assert second.next_cursor is None
