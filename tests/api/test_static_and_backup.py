import sqlite3
from datetime import datetime

from fastapi.testclient import TestClient

from api.backup import backup_sqlite
from api.main import create_app

from .conftest import make_settings


def test_spa_serving(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<html>pace</html>")
    (dist / "assets" / "app.js").write_text("console.log(1)")
    (dist / "sw.js").write_text("//sw")
    app = create_app(make_settings(tmp_path, static_dir=dist))
    with TestClient(app) as c:
        assert c.get("/").text == "<html>pace</html>"
        assert c.get("/plan").text == "<html>pace</html>"  # client-side route
        r = c.get("/assets/app.js")
        assert r.status_code == 200 and "immutable" in r.headers["cache-control"]
        assert c.get("/sw.js").headers["cache-control"] == "no-cache"
        assert c.get("/../secret").text == "<html>pace</html>"
        assert c.get("/api/nope").status_code == 401


def test_spa_not_built(tmp_path):
    with TestClient(create_app(make_settings(tmp_path))) as c:
        assert c.get("/").status_code == 404


def test_backup_rotation(tmp_path):
    db = tmp_path / "pace.db"
    con = sqlite3.connect(db)
    con.execute("create table t(x)")
    con.execute("insert into t values (42)")
    con.commit()
    con.close()
    out = tmp_path / "backups"
    for day in range(1, 18):
        path = backup_sqlite(str(db), str(out), now=datetime(2027, 1, day, 3, 0))
    assert len(list(out.glob("pace-*.db"))) == 14
    assert sqlite3.connect(path).execute("select x from t").fetchone() == (42,)
