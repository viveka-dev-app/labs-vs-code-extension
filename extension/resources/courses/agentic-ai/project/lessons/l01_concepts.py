from viveka.core import ask
from viveka.sales import get_sales

if __name__ == '__main__':
    print('Deterministic workflow:', get_sales('Bengaluru'))
    print('LLM answer:', ask('Be concise. If you lack data, say so.',
          'How did Bengaluru perform in September to November 2026?'))
