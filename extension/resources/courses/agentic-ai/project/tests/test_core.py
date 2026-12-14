from types import SimpleNamespace
from unittest.mock import Mock
import pytest
from pydantic import ValidationError

from viveka.sales import get_sales, SalesArgs
from viveka.retrieval import retrieve, rag_answer
from viveka.plan import Plan, make_plan
from viveka.agent import run_agent


def test_sales():
    facts = get_sales('Bengaluru')
    assert (facts['revenue'],facts['target'],facts['variance']) == (310000,330000,-20000)
    assert facts['attainment_pct'] == 93.94
    assert facts['months_below_target'] == ['2026-11']


def test_sql_injection_rejected():
    with pytest.raises(ValidationError):
        get_sales("Bengaluru' OR 1=1 --")


def test_policy():
    assert retrieve('discounts above 10 percent')[0]['id'] == 'P2'
    assert rag_answer('quantum teleportation') == 'Insufficient policy evidence.'


def test_schema():
    with pytest.raises(ValidationError):
        Plan(region='Delhi', task='sales_review')
    with pytest.raises(ValidationError):
        SalesArgs(region='Mumbai', arbitrary='x')


def test_plan_fake():
    fake = Mock(return_value=SimpleNamespace(content='{"region":"Chennai","task":"sales_review"}'))
    assert make_plan('Review Chennai', llm=fake).region == 'Chennai'


def call(name='get_sales', arguments='{"region":"Bengaluru"}'):
    payload = {'id':'call_1','type':'function','function':{'name':name,'arguments':arguments}}
    fn = SimpleNamespace(name=name, arguments=arguments)
    c = SimpleNamespace(id='call_1', function=fn, model_dump=lambda **kw:payload)
    return SimpleNamespace(content=None, tool_calls=[c])


def test_tool_roundtrip():
    def fake(messages, **kwargs):
        if messages[-1]['role'] == 'tool':
            assert messages[-1]['tool_call_id'] == 'call_1'
            assert '310000' in messages[-1]['content']
            return SimpleNamespace(content='Revenue 310000', tool_calls=None)
        return call()
    assert run_agent('Review Bengaluru', llm=fake) == 'Revenue 310000'


def test_unknown_tool():
    def fake(messages, **kwargs):
        if messages[-1]['role'] == 'tool':
            assert 'error' in messages[-1]['content']
            return SimpleNamespace(content='Cannot execute', tool_calls=None)
        return call(name='delete_database')
    assert run_agent('Test', llm=fake) == 'Cannot execute'


def test_round_budget():
    with pytest.raises(RuntimeError):
        run_agent('Review Bengaluru', llm=lambda *a,**k:call(), max_rounds=2)
