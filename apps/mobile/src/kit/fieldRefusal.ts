import { useState } from 'react';

export interface FieldRefusal<Value> {
  readonly value: Value;
}

export function fieldRefusal<Value>(value: Value): FieldRefusal<Value> {
  return { value };
}

/** Each report creates a new attempt, even for the same value. Report refusals only in response to a submit. */
export function useFieldRefusal<Value>(initial: Value) {
  const [result, setResult] = useState(() => fieldRefusal(initial));

  function report(value: Value): void {
    setResult(fieldRefusal(value));
  }

  return [result.value, report, result] as const;
}
