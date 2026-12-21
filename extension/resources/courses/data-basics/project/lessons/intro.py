"""A second course that uses only the shared trace helper."""
import sys
from viveka_trace import recorder


def lookup(item_id):
    with recorder.observed_call('lesson', 'tool:catalogue', 'lookup', 'tool',
                                source_kind='orchestrator'):
        if item_id == 'fail':
            raise ValueError('Synthetic lookup failed')
        return {'id': item_id, 'label': 'Synthetic item'}


if __name__ == '__main__':
    print(lookup('fail' if '--fail' in sys.argv[1:] else 'sample'))
