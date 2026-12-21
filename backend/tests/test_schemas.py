import pytest
from pydantic import ValidationError

from app.api.errors import ApiError
from app.api.users import (
    PROTECTED_INTERFACE_THEME_IDS,
    PreferencesUpdate,
    validate_theme_selection,
)
from app.auth.schemas import ChangePasswordRequest, RegisterRequest


def test_register_requires_long_password() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest(
            name="Pessoa Teste",
            email="pessoa@example.com",
            password="curta",
            privacyNoticeVersion="draft-1",
        )


def test_new_passwords_respect_bcrypt_limit() -> None:
    with pytest.raises(ValidationError):
        ChangePasswordRequest(currentPassword="atual", password="x" * 73)
    accepted = ChangePasswordRequest(currentPassword="atual", password="x" * 72)
    assert accepted.current_password == "atual"


def test_preferences_accept_gallery_view_for_my_work() -> None:
    preferences = PreferencesUpdate(demandView="gallery", showEmptyStages=True, focusView="all")
    assert preferences.demand_view == "gallery"


def test_preferences_accept_focus_views() -> None:
    preferences = PreferencesUpdate(
        demandView="list",
        showEmptyStages=False,
        stageOrder=[],
        focusView="today",
        savedViews=[
            {
                "id": "minha-visao",
                "name": "  Urgentes hoje  ",
                "query": "campanha",
                "companyId": "ALL",
                "status": "ALL",
                "priority": "URGENT",
                "focusView": "today",
            },
            {"id": "videos", "name": "Somente vídeos", "categoryId": "video"},
        ],
        personalColumns=[
            {"id": "fila", "name": "  Minha fila  ", "color": "#0F766E"},
            {"id": "fazendo", "name": "Fazendo", "color": "#2563EB"},
        ],
        personalPlacements={"demand-id": "fazendo"},
        activeThemeId="tema-azul",
        themeProfiles=[
            {
                "id": "tema-azul",
                "name": "  Azul executivo  ",
                "colors": {
                    "sidebar": "#102A43",
                    "background": "#F0F4F8",
                    "surface": "#FFFFFF",
                    "text": "#102A43",
                    "primary": "#186FAF",
                    "accent": "#62B0E8",
                    "highlight": "#F59E0B",
                },
            }
        ],
    )
    assert preferences.focus_view == "today"
    assert preferences.saved_views[0].name == "Urgentes hoje"
    assert preferences.saved_views[0].category_id == "ALL"
    assert preferences.saved_views[1].category_id == "video"
    assert preferences.personal_columns[0].name == "Minha fila"
    assert preferences.personal_placements["demand-id"] == "fazendo"
    assert preferences.active_theme_id == "tema-azul"
    assert preferences.theme_profiles[0].name == "Azul executivo"


@pytest.mark.parametrize("theme_id", sorted(PROTECTED_INTERFACE_THEME_IDS))
def test_preferences_protect_platform_themes(theme_id: str) -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(
            demandView="kanban",
            showEmptyStages=True,
            activeThemeId=theme_id,
            themeProfiles=[
                {
                    "id": theme_id,
                    "name": "Tentativa de alteração",
                    "colors": {
                        "sidebar": "#102A43",
                        "background": "#F0F4F8",
                        "surface": "#FFFFFF",
                        "text": "#102A43",
                        "primary": "#186FAF",
                        "accent": "#62B0E8",
                        "highlight": "#F59E0B",
                    },
                }
            ],
        )


@pytest.mark.parametrize("theme_id", sorted(PROTECTED_INTERFACE_THEME_IDS))
def test_preferences_accept_protected_interface_themes(theme_id: str) -> None:
    preferences = PreferencesUpdate(
        demandView="kanban",
        showEmptyStages=True,
        activeThemeId=theme_id,
        themeProfiles=[],
    )

    validate_theme_selection(preferences)


def test_preferences_reject_unregistered_interface_theme() -> None:
    preferences = PreferencesUpdate(
        demandView="kanban",
        showEmptyStages=True,
        activeThemeId="tema-inexistente",
        themeProfiles=[],
    )

    with pytest.raises(ApiError):
        validate_theme_selection(preferences)


def test_preferences_require_at_least_one_personal_column() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(
            demandView="kanban",
            showEmptyStages=True,
            stageOrder=[],
            focusView="all",
            personalColumns=[],
        )


def test_preferences_reject_unknown_focus_view() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(
            demandView="list",
            showEmptyStages=False,
            stageOrder=[],
            focusView="tomorrow",
        )


def test_preferences_reject_invalid_saved_view() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(
            demandView="kanban",
            showEmptyStages=True,
            stageOrder=[],
            focusView="all",
            savedViews=[
                {
                    "id": "invalida",
                    "name": "X",
                    "companyId": "ALL",
                    "status": "UNKNOWN",
                    "priority": "ALL",
                    "focusView": "all",
                }
            ],
        )
