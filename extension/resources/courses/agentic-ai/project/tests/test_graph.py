from types import SimpleNamespace
import json
import pytest
pytest.importorskip('langgraph')
from viveka.workflow import build_graph, start_review, finish_review, verify_draft
from lessons.l10_graph import build
from viveka.sales import get_sales


def fake(messages, **kwargs):
    if 'Return only a JSON object' in messages[0]['content']:
        return SimpleNamespace(content='{"region":"Bengaluru","task":"sales_review"}')
    data = json.loads(messages[-1]['content'])
    facts = data['facts']
    payload = {k:facts[k] for k in ('revenue','target','variance')}
    payload.update(policy_ids=[data['policies'][0]['id']], recommendation='Human review needed')
    return SimpleNamespace(content=json.dumps(payload))


def test_routes():
    g = build()
    assert g.invoke({'region':'Mumbai'})['route'] == 'standard_review'
    assert g.invoke({'region':'Bengaluru'})['route'] == 'corrective_review'


def test_reject_no_publish():
    g = build_graph(llm=fake)
    config, state = start_review(g,'Review Bengaluru sales')
    assert state.get('__interrupt__') and not state.get('report_path')
    result = finish_review(g, config, False)
    assert not result.get('report_path')


def test_approve(tmp_path, monkeypatch):
    import viveka.workflow as workflow
    monkeypatch.setattr(workflow,'ART',tmp_path)
    g = build_graph(llm=fake)
    config, state = start_review(g,'Review Bengaluru sales')
    assert list(tmp_path.iterdir()) == []
    result = finish_review(g, config, True)
    assert result['approved'] and len(list(tmp_path.glob('report-*.json'))) == 1


def test_bad_draft():
    assert not verify_draft({'revenue':0}, get_sales('Bengaluru'), [{'id':'P1'}])
