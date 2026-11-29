'use client'

// The live face check before risky actions (ADR-0066). When the API answers
// "FaceCheckNeeded", call() asks the mounted FacePrompt to run the selfie,
// then tries the action once more. Closing the selfie turns the action down.

export class FaceCancelled extends Error {
  constructor() { super('Take the selfie to carry on. Nothing was done.') }
}

type Asker = (message: string) => Promise<void>
let asker: Asker | null = null

export function registerFacePrompt(a: Asker | null) { asker = a }

export function askForFace(message: string): Promise<void> {
  return asker ? asker(message) : Promise.reject(new FaceCancelled())
}
