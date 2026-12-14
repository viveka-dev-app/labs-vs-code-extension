from pydantic import ValidationError
from viveka.plan import Plan, make_plan

if __name__ == '__main__':
    print('Schema:', Plan.model_json_schema())
    try:
        print(make_plan('Review Chennai sales').model_dump())
        Plan.model_validate_json('{"region":"Delhi","task":"sales_review"}')
    except ValidationError as exc:
        print('Rejected invalid output:', exc)
