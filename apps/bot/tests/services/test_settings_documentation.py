from app.services.settings_documentation import get_setting_documentation
from app.services.system_settings_service import bot_configuration_service


def test_env_example_description_is_available_to_settings_help():
    help_text = bot_configuration_service.get_setting_guidance('SUPPORT_MENU_ENABLED')

    assert 'меню поддержки' in help_text['description'].lower()
    assert help_text['format']
    assert help_text['example']


def test_configuration_comments_are_used_when_env_example_has_no_key():
    docs = get_setting_documentation('EMAIL_DATE_FORMAT')

    assert 'strftime' in docs['description']
