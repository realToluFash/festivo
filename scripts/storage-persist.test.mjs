import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = new URL('../infra/storage/persist.py', import.meta.url).pathname;

// A boto3 whose S3 is a JSON file, so the script runs without LocalStack or a network.
const BOTO3 = `
import json, os

STATE = os.environ["STUB_STATE"]


def load():
    with open(STATE) as handle:
        return json.load(handle)


def store(state):
    with open(STATE, "w") as handle:
        json.dump(state, handle)


class Body:
    def __init__(self, data):
        self.data = data

    def read(self):
        return self.data


class Paginator:
    def __init__(self, state):
        self.state = state

    def paginate(self, Bucket):
        if self.state.get("list_fails"):
            raise RuntimeError("listing failed")
        objects = self.state["buckets"].get(Bucket, {})
        yield {"Contents": [{"Key": k, "ETag": v["etag"]} for k, v in objects.items()]}


class Client:
    def get_paginator(self, name):
        return Paginator(load())

    def head_object(self, Bucket, Key):
        return load()["buckets"][Bucket][Key]["head"]

    def get_object(self, Bucket, Key):
        return {"Body": Body(load()["buckets"][Bucket][Key]["body"].encode())}

    def put_object(self, Bucket, Key, Body, **args):
        state = load()
        state["buckets"].setdefault(Bucket, {})[Key] = {
            "etag": "restored", "body": Body.read().decode(), "head": args,
        }
        store(state)


def client(*args, **kwargs):
    return Client()
`;

let dir;
let state;

const objectOf = (body, contentType = 'image/jpeg', etag = body) => ({
  etag,
  body,
  head: { ContentType: contentType },
});

function s3(buckets, extra = {}) {
  writeFileSync(state, JSON.stringify({ buckets, ...extra }));
}

function persist(mode) {
  return spawnSync('python3', [SCRIPT, mode], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      PYTHONPATH: join(dir, 'stub'),
      PERSIST_DIR: join(dir, 'volume'),
      PERSIST_BUCKETS: 'pub',
      STUB_STATE: state,
    },
  });
}

const buckets = () => JSON.parse(readFileSync(state, 'utf8')).buckets;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'persist-'));
  state = join(dir, 'state.json');
  mkdirSync(join(dir, 'stub/botocore'), { recursive: true });
  writeFileSync(join(dir, 'stub/boto3.py'), BOTO3);
  writeFileSync(join(dir, 'stub/botocore/__init__.py'), '');
  writeFileSync(
    join(dir, 'stub/botocore/config.py'),
    'class Config:\n    def __init__(self, **kw): pass\n',
  );
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('infra/storage/persist.py', () => {
  it('puts a saved object back with its bytes and content type', () => {
    s3({ pub: { 'event_cover/a': objectOf('bytes', 'image/webp') } });
    expect(persist('save').status).toBe(0);

    s3({ pub: {} });
    expect(persist('restore').status).toBe(0);

    expect(buckets().pub['event_cover/a'].body).toBe('bytes');
    expect(buckets().pub['event_cover/a'].head.ContentType).toBe('image/webp');
  });

  it('drops a key from the volume once it is deleted from the store', () => {
    s3({ pub: { a: objectOf('1'), b: objectOf('2') } });
    persist('save');
    s3({ pub: { b: objectOf('2') } });
    persist('save');

    s3({ pub: {} });
    persist('restore');

    expect(Object.keys(buckets().pub)).toEqual(['b']);
  });

  it('leaves the copy alone when the bucket cannot be listed', () => {
    s3({ pub: { a: objectOf('1') } });
    persist('save');
    s3({ pub: {} }, { list_fails: true });
    expect(persist('save').status).toBe(0);

    s3({ pub: {} });
    persist('restore');

    expect(Object.keys(buckets().pub)).toEqual(['a']);
  });

  it('keeps saving the rest of the bucket when one key cannot be written', () => {
    s3({ pub: { p: objectOf('1'), 'p/q': objectOf('2'), z: objectOf('3') } });
    const saved = persist('save');

    expect(saved.status).toBe(0);
    expect(saved.stdout).toContain('skipped pub/');
    s3({ pub: {} });
    persist('restore');
    expect(Object.keys(buckets().pub)).toContain('z');
    expect(existsSync(join(dir, 'volume/pub/data/z'))).toBe(true);
  });
});
