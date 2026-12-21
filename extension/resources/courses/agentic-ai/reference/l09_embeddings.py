"""Optional real semantic retrieval; select an Ollama embedding model in Viveka Labs."""
import json
import os
import urllib.request
from math import sqrt
from viveka.core import ROOT
from viveka_trace import recorder


def embed(texts):
    with recorder.observed_call('lesson', 'model:ollama-embed', 'embed', 'model', source_kind='orchestrator'):
        body = json.dumps({'model':os.environ['VIVEKA_EMBED_MODEL'],'input':texts}).encode()
        req = urllib.request.Request('http://127.0.0.1:11434/api/embed', data=body,
                                     headers={'Content-Type':'application/json'})
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)['embeddings']


def cosine(a,b):
    return sum(x*y for x,y in zip(a,b))/(sqrt(sum(x*x for x in a))*sqrt(sum(y*y for y in b)))

if __name__ == '__main__':
    docs = json.loads((ROOT/'data/policy.json').read_text())
    question = 'Who must authorize a price reduction of 15 percent?'
    vectors = embed([question]+[d['text'] for d in docs])
    scores = sorted([(cosine(vectors[0],v),d['id'])
                     for v,d in zip(vectors[1:],docs)], reverse=True)
    print(scores)


