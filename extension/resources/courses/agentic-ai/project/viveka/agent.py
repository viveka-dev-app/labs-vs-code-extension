import json
from viveka.core import chat, trace
from viveka.sales import SalesArgs, get_sales

TOOLS = [{'type': 'function', 'function': {
    'name': 'get_sales',
    'description': 'Return trusted sales totals for one region.',
    'parameters': SalesArgs.model_json_schema()}}]


def run_agent(question, llm=chat, max_rounds=4):
    messages = [
        {'role': 'system', 'content': 'Use get_sales before answering any '
         'sales question. Never invent numbers. Ask for region if missing.'},
        {'role': 'user', 'content': question}]
    for _ in range(max_rounds):
        msg = llm(messages, tools=TOOLS)
        calls = msg.tool_calls or []
        if not calls:
            if not msg.content:
                raise ValueError('Empty final response')
            return msg.content
        messages.append({'role': 'assistant', 'content': msg.content or '',
                         'tool_calls': [c.model_dump(exclude_none=True)
                                        for c in calls]})
        for call in calls:
            try:
                if call.function.name != 'get_sales':
                    raise ValueError('Unknown tool')
                args = SalesArgs.model_validate_json(call.function.arguments)
                result = get_sales(args.region)
                trace('tool', name='get_sales', status='ok', region=args.region)
            except (ValueError, TypeError) as exc:
                result = {'error': type(exc).__name__}
                trace('tool', name=call.function.name, status='error')
            messages.append({'role': 'tool', 'tool_call_id': call.id,
                             'content': json.dumps(result)})
    raise RuntimeError('Agent exceeded the tool-round budget')
