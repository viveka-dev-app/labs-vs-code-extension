from viveka.plan import make_plan
from viveka.sales import get_sales, REGIONS

if __name__ == '__main__':
    question = input('Sales review request: ').strip()
    plan = make_plan(question)
    named = [r for r in REGIONS if r.lower() in question.lower()]
    if named != [plan.region]:
        raise ValueError('Specify exactly one supported region')
    print('Plan:', plan.model_dump())
    print('Observation:', get_sales(plan.region))
