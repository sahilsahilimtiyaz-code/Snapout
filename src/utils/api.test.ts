import test from 'node:test';
import assert from 'node:assert/strict';
import { extractOpenAiCompatText } from './api';

test('extractOpenAiCompatText extracts standard string, multipart, and reasoning responses cleanly', () => {
  assert.equal(
    extractOpenAiCompatText(
      JSON.stringify({
        choices: [{ message: { content: 'Put the phone down now.' } }],
      }),
      'openrouter'
    ),
    'Put the phone down now.'
  );

  assert.equal(
    extractOpenAiCompatText(
      JSON.stringify({
        choices: [{ message: { content: [{ text: 'Stop scrolling.' }, { text: 'Lock engaged.' }] } }],
      }),
      'grok'
    ),
    'Stop scrolling. Lock engaged.'
  );

  assert.equal(
    extractOpenAiCompatText(
      JSON.stringify({
        choices: [{ message: { content: '', reasoning_content: 'Wake up and close Reels.' } }],
      }),
      'opencode-zen'
    ),
    'Wake up and close Reels.'
  );
});

test('extractOpenAiCompatText throws descriptive error when provider returns HTTP 200 error payload or empty content', () => {
  assert.throws(
    () =>
      extractOpenAiCompatText(
        JSON.stringify({ error: { message: 'Insufficient credits' } }),
        'openrouter'
      ),
    /Insufficient credits/
  );

  assert.throws(
    () => extractOpenAiCompatText(JSON.stringify({ choices: [] }), 'grok'),
    /empty response/i
  );

  assert.throws(
    () => extractOpenAiCompatText('<html>Not JSON</html>', 'openrouter'),
    /invalid JSON/i
  );
});
