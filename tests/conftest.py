import os
import tempfile

# Never touch the real conversation memory or API from tests.
os.environ["LUCIE_DATA_DIR"] = tempfile.mkdtemp(prefix="lucie-test-")
os.environ["GROQ_API_KEY"] = "test-key"
