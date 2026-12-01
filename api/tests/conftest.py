import sys
from pathlib import Path

import pytest

# ensure `app` package is importable when running pytest from anywhere
API_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(API_DIR))

from app.core import state  # noqa: E402
from app.core.db import init_db  # noqa: E402
from app.core.registry import ToolRegistry  # noqa: E402

# isolate cache + db in a temp location for tests
import tempfile  # noqa: E402

_tmp = tempfile.mkdtemp(prefix="recon-test-")


def pytest_configure(config):  # noqa: ANN001
    from app.core import cache as cache_mod
    from app.core import settings as settings_mod

    cache_path = Path(_tmp) / "cache.db"
    settings_mod.CACHE_DB_PATH = cache_path
    cache_mod.CACHE_DB_PATH = cache_path


@pytest.fixture
def registry() -> ToolRegistry:
    return ToolRegistry().discover()
