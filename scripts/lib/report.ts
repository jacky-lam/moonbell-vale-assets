export type CheckId =
  'V-1' | 'V-2' | 'V-3' | 'V-4' | 'V-5' | 'V-6' | 'V-7' | 'V-8' | 'V-9' | 'V-10';

export interface Problem {
  check: CheckId;
  message: string;
}

export const formatProblem = ({ check, message }: Problem): string => `${check} ${message}`;
