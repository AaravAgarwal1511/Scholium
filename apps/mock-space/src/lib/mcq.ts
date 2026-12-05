// The MCQ interface's model — pure, outside React, the same way model.ts holds
// the append-only rules for a written attempt. `McqState` is what an MCQ
// `Attempt.mcq` actually stores; everything else here builds or reads one.

export type Letter = "A" | "B" | "C" | "D";

/** One question's placement in the composed PDF, top-origin points on a
 *  0-based output page — the same model space PageGeometry already uses
 *  (see coords.ts), so no flip is needed to render it. */
export interface McqBand {
  page: number;
  yTopPt: number;
  yBotPt: number;
}

export interface McqQuestion {
  seq: number;
  label: string;
  answer: Letter;
  bands: McqBand[];
}

export interface McqState {
  questions: McqQuestion[];
  /** Parallel to `questions`. null = unanswered. */
  choices: (Letter | null)[];
}

/** The freshly-opened state for an MCQ attempt: every question unanswered. */
export function createMcqState(questions: McqQuestion[]): McqState {
  return { questions, choices: questions.map(() => null) };
}

/**
 * Records a choice — but only once. This is the MCQ analogue of model.ts's
 * `setPending` never moving `commitIndex` backwards: once a question has been
 * answered, nothing in this module can change what was recorded for it. A
 * second click at the same index is a no-op, not an overwrite.
 */
export function choose(state: McqState, index: number, letter: Letter): McqState {
  if (index < 0 || index >= state.choices.length) return state;
  if (state.choices[index] !== null) return state;
  const choices = state.choices.slice();
  choices[index] = letter;
  return { ...state, choices };
}

export interface McqScore {
  correct: number;
  answered: number;
  total: number;
}

export function score(state: McqState): McqScore {
  let correct = 0;
  let answered = 0;
  for (let i = 0; i < state.questions.length; i++) {
    const choice = state.choices[i];
    if (choice === null || choice === undefined) continue;
    answered++;
    if (choice === state.questions[i].answer) correct++;
  }
  return { correct, answered, total: state.questions.length };
}
