"""Owner rules for returns: zarqa_settings/returns, with safe defaults when it is missing."""
DEFAULTS = {'days': 7, 'autoApproveDays': 2, 'autoRefund': True}
LIMITS = {'days': (1, 30), 'autoApproveDays': (0, 14)}
DAY = 24 * 60 * 60


def clean_settings(data):
    out = dict(DEFAULTS)
    if isinstance(data, dict):
        if isinstance(data.get('autoRefund'), bool):
            out['autoRefund'] = data['autoRefund']
        for key, (low, high) in LIMITS.items():
            if type(data.get(key)) is int and low <= data[key] <= high:
                out[key] = data[key]
    return out


def load_return_settings(db):
    snapshot = db.collection('zarqa_settings').document('returns').get()
    return clean_settings(snapshot.to_dict() if snapshot.exists else None)
