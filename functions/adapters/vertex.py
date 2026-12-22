"""Gemini on Vertex AI, called as the Functions' own service account, so there
is no key to store. The emulator never calls it and gets a sample instead.
"""
import logging

import requests

from shared.config import IS_EMULATOR

MODEL = 'gemini-3.5-flash-lite'
SCOPE = 'https://www.googleapis.com/auth/cloud-platform'
IS_MOCK = IS_EMULATOR
TIMEOUT = 20


class AiError(Exception):
    """The model gave no usable answer."""


def _token():
    import google.auth
    from google.auth.transport.requests import Request
    credentials, project = google.auth.default(scopes=[SCOPE])
    credentials.refresh(Request())
    return credentials.token, project


def generate(system, prompt, schema=None, max_tokens=600, post=requests.post, token=_token):
    """The model's text; JSON text when a schema is given."""
    access, project = token()
    config = {'temperature': 0.3, 'maxOutputTokens': max_tokens}
    if schema:
        config.update(responseMimeType='application/json', responseSchema=schema)
    try:
        response = post(
            f'https://aiplatform.googleapis.com/v1/projects/{project}/locations/global/publishers/google/models/{MODEL}:generateContent',
            headers={'Authorization': f'Bearer {access}'}, timeout=TIMEOUT,
            json={'systemInstruction': {'parts': [{'text': system}]},
                  'contents': [{'role': 'user', 'parts': [{'text': prompt}]}], 'generationConfig': config})
    except requests.RequestException as exc:
        raise AiError(type(exc).__name__) from exc
    if response.status_code != 200:
        # The body can quote the prompt, so only the status is logged.
        logging.warning('Vertex AI answered %s', response.status_code)
        raise AiError(f'HTTP {response.status_code}')
    candidate = next(iter(response.json().get('candidates') or []), {})
    text = ''.join(part.get('text', '') for part in (candidate.get('content') or {}).get('parts') or [] if not part.get('thought'))
    # A cut-off answer is not a usable draft.
    if candidate.get('finishReason') != 'STOP' or not text.strip():
        raise AiError(str(candidate.get('finishReason')))
    return text.strip()
