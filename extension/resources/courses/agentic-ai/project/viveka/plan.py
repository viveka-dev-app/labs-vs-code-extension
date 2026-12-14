from typing import Literal
from pydantic import BaseModel, ConfigDict
from viveka.core import chat

class Plan(BaseModel):
    model_config = ConfigDict(extra='forbid')
    region: Literal['Bengaluru', 'Mumbai', 'Chennai']
    task: Literal['sales_review']


def make_plan(question, llm=chat):
    messages = [{'role': 'system', 'content': 'Return only a JSON object '
                 'with region and task. Task must be sales_review. '
                 'Do not guess an absent or unsupported region.'},
                {'role': 'user', 'content': question}]
    msg = llm(messages, response_format={'type': 'json_object'})
    return Plan.model_validate_json(msg.content or '')
