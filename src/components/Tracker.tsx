import { stageHint, STAGES, progressPercent } from "../../shared/stages.js";
import type { Side, StageId } from "../../shared/types.js";

export function Tracker({ side, stage, onStage, context }: { side: Side; stage: StageId; onStage: (stage: StageId) => void; context: string[] }) {
  const current = STAGES.findIndex((item) => item.id === stage);
  return (
    <section className="tracker" aria-label="Progress">
      <div className="tracker-head">
        <h2>{side === "buy" ? "This hunt" : "This listing"}</h2>
        <p>{stageHint(stage, side)}</p>
        <strong>{progressPercent(stage)}%</strong>
      </div>
      <ol className="rail">
        {STAGES.map((item, index) => (
          <li key={item.id} className={index < current ? "done" : index === current ? "current" : ""}>
            <button type="button" aria-current={item.id === stage ? "step" : undefined} onClick={() => onStage(item.id)}>
              <span className="dot">{index + 1}</span>
              <span>{item.label}</span>
            </button>
          </li>
        ))}
      </ol>
      {context.length > 0 && (
        <ul className="context">
          {context.map((item) => <li key={item}>{item}</li>)}
        </ul>
      )}
    </section>
  );
}
