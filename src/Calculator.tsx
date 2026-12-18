import { useState } from "react";
import { ArrowLeft, ChevronRight, CircleHelp, MapPin } from "lucide-react";
import type { Gender } from "./model";
import {
  calculateRegionalKinship,
  dialectRegions,
  readSavedDialect,
  saveDialect,
} from "./regionalKinship";
import type { DialectId } from "./regionalKinship";

const kinshipStepButtons = [
  "爸爸",
  "妈妈",
  "老公",
  "老婆",
  "哥哥",
  "弟弟",
  "姐姐",
  "妹妹",
  "儿子",
  "女儿",
] as const;

export default function Calculator({ gender }: { gender: Gender }) {
  const [dialect, setDialect] = useState<DialectId>(readSavedDialect);
  const [steps, setSteps] = useState<string[]>([]);
  const [sex, setSex] = useState<0 | 1>(gender === "female" ? 0 : 1);
  const [reverse, setReverse] = useState(false);

  const activeRegion =
    dialectRegions.find((r) => r.id === dialect) ?? dialectRegions[0];
  const { primary, mandarin } = calculateRegionalKinship({
    steps,
    sex,
    dialect,
    reverse,
  });

  const showMandarinRef =
    dialect !== "mandarin" &&
    mandarin.length > 0 &&
    mandarin.join(" / ") !== primary.join(" / ");

  function selectDialect(next: DialectId) {
    setDialect(next);
    saveDialect(next);
  }

  return (
    <div className="calculator">
      {/* Step 1: Select Regional Dialect FIRST */}
      <section className="dialect-picker" aria-label="第一步：选择地区方言">
        <div className="dialect-picker-head">
          <span className="dialect-label">
            <MapPin size={14} />
            第一步：选择地区方言
          </span>
          <small>{activeRegion.area}</small>
        </div>
        <div className="dialect-grid" role="radiogroup" aria-label="地区方言">
          {dialectRegions.map((region) => (
            <button
              type="button"
              role="radio"
              aria-checked={dialect === region.id}
              key={region.id}
              className={`dialect-chip ${dialect === region.id ? "active" : ""}`}
              onClick={() => selectDialect(region.id)}
            >
              {region.short}
            </button>
          ))}
        </div>
      </section>

      {/* Controls: Self gender + Direction (我叫TA / TA叫我) */}
      <div className="calculator-controls-row">
        <div className="calculator-sex">
          <span>我是</span>
          <button
            type="button"
            className={sex === 1 ? "active" : ""}
            onClick={() => setSex(1)}
          >
            男
          </button>
          <button
            type="button"
            className={sex === 0 ? "active" : ""}
            onClick={() => setSex(0)}
          >
            女
          </button>
        </div>
        <div className="calculator-sex">
          <button
            type="button"
            className={!reverse ? "active" : ""}
            onClick={() => setReverse(false)}
          >
            我叫 TA
          </button>
          <button
            type="button"
            className={reverse ? "active" : ""}
            onClick={() => setReverse(true)}
          >
            TA 叫我
          </button>
        </div>
      </div>

      {/* Step Chain Display */}
      <div className="calculator-chain">
        <span>我</span>
        {steps.map((s, i) => (
          <span key={i}>
            <ChevronRight size={12} />
            {s}
          </span>
        ))}
        {!steps.length && <small>点下方亲属关系逐级拼接</small>}
      </div>

      {/* Regional Dialect Result */}
      <div className="calculator-result">
        <span>
          {activeRegion.name} · {reverse ? "对方这样叫我" : "我可以这样叫"}
        </span>
        <strong>
          {primary.length
            ? primary.join(" / ")
            : steps.length
              ? "暂未找到对应称谓"
              : "请选择关系"}
        </strong>
        {showMandarinRef && (
          <small className="calculator-mandarin-ref">
            普通话对应：{mandarin.join(" / ")}
          </small>
        )}
      </div>

      {/* Kinship Step Buttons */}
      <div className="kinship-buttons">
        {kinshipStepButtons.map((s) => (
          <button
            type="button"
            key={s}
            disabled={steps.length >= 8}
            onClick={() => setSteps([...steps, s])}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="calculator-actions">
        <button
          type="button"
          onClick={() => setSteps(steps.slice(0, -1))}
          disabled={!steps.length}
        >
          <ArrowLeft size={15} />
          退一步
        </button>
        <button
          type="button"
          onClick={() => setSteps([])}
          disabled={!steps.length}
        >
          重新开始
        </button>
      </div>

      <p className="calculator-note">
        <CircleHelp size={14} />
        已内置官话、北方官话、西南官话、四川方言、湘语、赣语、客家话、闽语、粤语称谓。同一方言区县之间偶有差异，未覆盖的深层远亲会自动参考通用称谓补全。
      </p>
    </div>
  );
}
