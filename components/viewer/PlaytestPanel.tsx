import {
  formatTimingError,
  getAverageErrorMs,
  type PlaytestSnapshot,
} from "@/lib/smx/playtest";

interface PlaytestPanelProps {
  snapshot: PlaytestSnapshot;
  isMapping: boolean;
  inputOffsetMs: number;
  onInputOffsetChange: (offsetMs: number) => void;
  onResetKeys: () => void;
}

export default function PlaytestPanel({
  snapshot,
  isMapping,
  inputOffsetMs,
  onInputOffsetChange,
  onResetKeys,
}: PlaytestPanelProps) {
  const { results, lastPass } = snapshot;
  const averageErrorMs = getAverageErrorMs(results);

  return (
    <div className="playtest-panel">
      <dl className="playtest-results">
        <div>
          <dt>Hits</dt>
          <dd>{results.hits}</dd>
        </div>
        <div>
          <dt>Misses</dt>
          <dd>{results.misses}</dd>
        </div>
        <div>
          <dt>Mines hit</dt>
          <dd>{results.minesHit}</dd>
        </div>
        <div>
          <dt>Combo (best)</dt>
          <dd>
            {results.combo} ({results.maxCombo})
          </dd>
        </div>
        <div>
          <dt>Average timing</dt>
          <dd>
            {averageErrorMs === null ? "–" : formatTimingError(averageErrorMs)}
          </dd>
        </div>
        {lastPass && (
          <div>
            <dt>Last loop</dt>
            <dd>
              {lastPass.hits} hit, {lastPass.misses} missed
            </dd>
          </div>
        )}
      </dl>
      <div className="playtest-options">
        <label>
          Input Offset
          <input
            aria-label="Input offset"
            type="range"
            min="-250"
            max="250"
            step="1"
            value={inputOffsetMs}
            onChange={(event) =>
              onInputOffsetChange(Number(event.target.value))
            }
          />
          <output>{inputOffsetMs} ms</output>
        </label>
        <button type="button" onClick={onResetKeys}>
          Reset keys
        </button>
      </div>
      <p
        className={isMapping ? "playtest-hint is-mapping" : "playtest-hint"}
        role="status"
      >
        {isMapping
          ? "Press a key for the highlighted lane, or Esc to cancel."
          : "Click a lane's key to change it. If your average timing is late, raise the input offset by that much. Timing is approximate, not official SMX judging. Rolls, lifts, mine pits and hold releases aren't judged."}
      </p>
    </div>
  );
}
