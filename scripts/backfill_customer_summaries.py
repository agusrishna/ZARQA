"""Count orders made before customer summaries existed.

Dry run by default: prints how many orders would be read. With --apply it
writes zarqa_customers/{uid}. Each order event is counted once, so the
script is safe to rerun.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project-id', required=True)
    parser.add_argument('--database-id', required=True, choices=['(default)', 'zarqa-staging'])
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()

    from google.cloud import firestore
    from services.customer_summary import backfill_customers

    db = firestore.Client(project=args.project_id, database=args.database_id)
    if not args.apply:
        count = db.collection('orders').count().get()[0][0].value
        print(f'Dry run: {count} orders would be read. Rerun with --apply to write summaries.')
        return
    print(f'Counted {backfill_customers(db=db)} new customer events.')


if __name__ == '__main__':
    main()
