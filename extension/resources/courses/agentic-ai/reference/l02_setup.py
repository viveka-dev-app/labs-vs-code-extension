import json
import os
import platform
import urllib.request
from viveka.core import MODEL, BASE

if __name__ == '__main__':
    print(platform.platform(), platform.python_version())
    headers = {'Authorization': 'Bearer ' + os.environ.get('VIVEKA_API_KEY', 'ollama')}
    request = urllib.request.Request(BASE.rstrip('/') + '/models', headers=headers)
    with urllib.request.urlopen(request, timeout=10) as response:
        ids = [item['id'] for item in json.load(response)['data']]
    print('Available provider models:', ids)
    assert MODEL in ids, 'Selected model is unavailable; choose another model in Viveka Labs'
