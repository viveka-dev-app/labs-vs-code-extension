from viveka.core import chat

if __name__ == '__main__':
    history = [{'role':'system','content':'Answer concisely.'}]
    for text in ('My chosen sales region is Mumbai.', 'Which region did I choose?'):
        history.append({'role':'user','content':text})
        msg = chat(history)
        print(msg.content)
        history.append({'role':'assistant','content':msg.content or ''})
    print('Without memory:', chat([{'role':'user','content':
          'Which region did I choose?'}]).content)
