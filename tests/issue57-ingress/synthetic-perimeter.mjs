// OFFLINE FIXTURE ONLY. No HTTP listener, application import, environment,
// credentials, provider adapter or production readiness attestation exists here.
const fixtureId = 'issue57-ingress-8007081222-synthetic-only'

export class SyntheticPerimeter {
  #origins; #producers; #active = new Set(); #effects = new Set();
  #closed = false; #generation = 0; #coverage; #lossAccepted = false;
  #selected;

  constructor({ id, origins, producers, coverage }) {
    if (id !== fixtureId || !origins?.length || new Set(origins).size !== origins.length ||
        origins.some(origin => !/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin))) {
      throw Error('SYNTHETIC_INPUT_REQUIRED')
    }
    if (!producers?.length || new Set(producers.map(p => p.id)).size !== producers.length ||
        producers.some(p => !/^[a-z-]+$/.test(p.id) || typeof p.active !== 'boolean')) {
      throw Error('SYNTHETIC_PRODUCER_REQUIRED')
    }
    this.#origins = new Set(origins)
    this.#producers = new Map(producers.map(p => [p.id, { before: p.active, active: p.active }]))
    // This is a declared property of the artificial world, never provider proof.
    this.#coverage = coverage === 'closed-artificial-world'
  }

  async invoke({ origin, producer }, handler) {
    if ((origin && producer) || (!origin && !producer)) throw Error('ONE_ENTRY_REQUIRED')
    if (origin && !this.#origins.has(origin)) throw Error('UNREGISTERED_ORIGIN')
    if (producer && !this.#producers.has(producer)) throw Error('UNREGISTERED_PRODUCER')
    if (this.#closed || (producer && !this.#producers.get(producer).active)) {
      return { status: 503, acknowledged: false, retryAfter: 15 }
    }
    const admission = Symbol('admission')
    this.#active.add(admission)
    try {
      return await handler({ handoff: () => {
        // A late handoff after a handler has finished is outside the observable
        // boundary and must refuse rather than certify an incomplete drain.
        if (!this.#active.has(admission)) throw Error('ADMISSION_FINISHED')
        const effect = Symbol('remote-outcome')
        this.#effects.add(effect)
        return { settle: () => {
          if (!this.#effects.delete(effect)) throw Error('OUTCOME_ALREADY_SETTLED')
        } }
      } })
    } finally { this.#active.delete(admission) }
  }

  stop() {
    if (this.#closed) throw Error('ALREADY_STOPPED')
    this.#closed = true
    this.#lossAccepted = false
    this.#generation++
    for (const p of this.#producers.values()) p.active = false
    return this.#generation
  }

  acceptSyntheticLossDecision() { this.#lossAccepted = true }

  status() {
    const reasons = []
    if (!this.#closed) reasons.push('ADMISSION_OPEN')
    if (!this.#coverage) reasons.push('ORIGIN_OR_DIRECT_WRITER_COVERAGE_UNKNOWN')
    if (this.#active.size) reasons.push('ADMITTED_WORK_REMAINS')
    if (this.#effects.size) reasons.push('EXTERNAL_OUTCOME_UNKNOWN')
    if (!this.#lossAccepted) reasons.push('UPSTREAM_RETRY_OR_LOSS_DECISION_MISSING')
    return { fixtureOnly: true, generation: this.#generation,
      phase: reasons.length ? 'NO_GO' : 'DRAINED_SYNTHETIC_ONLY', reasons,
      active: this.#active.size, unresolvedEffects: this.#effects.size,
      producers: Object.fromEntries([...this.#producers].map(([id, p]) => [id, p.active])) }
  }

  select({ generation, artifact, input, healthy, atomicCompatible }) {
    if (generation !== this.#generation || this.status().reasons.length ||
        !/^synthetic-(candidate|fallback)-[a-z0-9]+$/.test(artifact) ||
        !/^synthetic-input-[a-z0-9]+$/.test(input) || healthy !== true || atomicCompatible !== true) {
      throw Error('RESUME_SELECTION_REFUSED')
    }
    this.#selected = { generation, artifact, input }
  }

  resume({ generation, artifact, input }) {
    const selected = this.#selected
    if (!selected || this.status().reasons.length || generation !== selected.generation ||
        artifact !== selected.artifact || input !== selected.input) throw Error('RESUME_REFUSED')
    for (const p of this.#producers.values()) p.active = p.before
    this.#closed = false
    this.#selected = undefined
  }
}

export const syntheticFixtureId = fixtureId
