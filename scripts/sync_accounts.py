"""Import Firebase Auth metadata without changing access or inventing historical counts."""
from pathlib import Path
from inference.activity import Activity

def main():
    store = Activity(Path("inference/private/activity.sqlite3"))
    if not store.cloud:
        raise RuntimeError("Enable AREWAAH_FIRESTORE_SYNC first")
    count = store.reconcile()
    store.sync()
    print("Accounts imported:", count)

if __name__ == "__main__":
    main()
