from unittest.mock import AsyncMock, Mock

import pytest

from app.errors import AppError
from app.settings import Settings
from app.studio.email import SmtpEmailSender


@pytest.mark.asyncio
@pytest.mark.parametrize("cloud", [False, True])
@pytest.mark.parametrize("path", ["/studio/signin?token=test", "/p/test"])
async def test_smtp_email_contains_absolute_frontend_link(cloud, path, monkeypatch):
    cloud_settings = (
        {
            "supabase_url": "https://storage.example",
            "supabase_db_url": "postgresql://db.example",
            "supabase_secret_key": "test",
            "signing_master_key": "test",
        }
        if cloud
        else {}
    )
    settings = Settings(
        _env_file=None,
        smtp_host="smtp.example",
        studio_public_url="https://frontend.example/",
        **cloud_settings,
    )
    sender = SmtpEmailSender(settings, Mock(send=AsyncMock()))
    deliver = Mock()
    monkeypatch.setattr(sender, "_deliver", deliver)

    await sender.send(
        to_email="test@example.com", subject="Test", body_text="Open the link.", link_url=path
    )

    message = deliver.call_args.args[0]
    assert message.get_content().splitlines()[-1] == f"https://frontend.example{path}"


@pytest.mark.asyncio
async def test_smtp_refuses_relative_link_without_public_origin(monkeypatch):
    settings = Settings(_env_file=None, smtp_host="smtp.example")
    sender = SmtpEmailSender(settings, Mock(send=AsyncMock()))
    deliver = Mock()
    monkeypatch.setattr(sender, "_deliver", deliver)

    with pytest.raises(AppError, match="public Studio URL"):
        await sender.send(
            to_email="test@example.com",
            subject="Test",
            body_text="Open the link.",
            link_url="/studio/signin?token=test",
        )

    deliver.assert_not_called()
