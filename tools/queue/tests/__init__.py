import os

for name in ("SOIRELY_WORKER", "SQ_RUN_DIR"):
    os.environ.pop(name, None)
