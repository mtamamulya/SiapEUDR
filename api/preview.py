"""Server GET untuk satu contoh pengurus sintetis. Tidak menerima operasi tulis."""
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from api.local import create_app
from api.workspace import EXAMPLE, MANAGER, Workspace


def seed(space):
    oid = space.create(MANAGER, EXAMPLE, "preview-de01")["id"]
    space.confirm(MANAGER, oid, dict(order_id=oid, version=1, decision="CONFIRM"))
    gate = space.approvals(MANAGER)[0]
    # Keputusan eksplisit fixture T03, tidak mengaktifkan penugasan.
    space.decide(MANAGER,gate["id"],dict(subject_id=gate["subject_id"],revision=gate["revision"],
                 order_version=1,decision="REJECT",reason="Uji T03 sintetis"),"reject-contact")
    assert space.tasks(MANAGER,oid) == []
    return oid


if __name__ == "__main__":
    with TemporaryDirectory() as root:
        lab = Workspace(Path(root)/"preview.sqlite")
        seed(lab)
        app = create_app(lab, origin="http://127.0.0.1:3033")
        uvicorn.run(app,host="127.0.0.1",port=8033,proxy_headers=False,access_log=False)
