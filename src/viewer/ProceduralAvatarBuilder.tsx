import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  createParametricHumanHeadGeometry,
  DEFAULT_HEAD_FINE_TUNING,
  type HeadFineTuningParams,
} from "../anatomy/parametricHead3DMM";
import {
  FacialRig,
  type FacialExpression,
  type VisemeId,
  type VisemeWeights,
  type EyePose,
} from "../facial/ProceduralFacialAnimationSystem";

export type ProceduralAvatarConfig = {
  name: string;
  skinColor: string;
  hairColor: string;
  eyeColor: string;
  shirtColor: string;
  backgroundColor: string;
  expression: FacialExpression;
  expressionIntensity: number;
  viseme: VisemeId;
  visemeIntensity: number;
  gazeX: number;
  gazeY: number;
  headTuning: Partial<HeadFineTuningParams>;
};

export const DEFAULT_PROCEDURAL_AVATAR_CONFIG: ProceduralAvatarConfig = {
  name: "Meu Avatar",
  skinColor: "#c98e6b",
  hairColor: "#30231f",
  eyeColor: "#49352b",
  shirtColor: "#334b70",
  backgroundColor: "#171b27",
  expression: "neutral",
  expressionIntensity: 0.55,
  viseme: "sil",
  visemeIntensity: 1,
  gazeX: 0,
  gazeY: 0,
  headTuning: { ...DEFAULT_HEAD_FINE_TUNING },
};

const panelStyle: React.CSSProperties = {
  background: "#171923", color: "#eef0f7", border: "1px solid #353b4d",
  borderRadius: 12, padding: 14, font: "13px/1.45 system-ui",
};
const fieldStyle: React.CSSProperties = {
  width: "100%", accentColor: "#8296ff", marginTop: 5,
};
const inputStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", padding: "8px 9px", borderRadius: 7,
  border: "1px solid #41485c", background: "#0e111a", color: "#f5f6fb",
};

function AvatarHead({ config, facial }: { config: ProceduralAvatarConfig; facial: FacialRig }) {
  const headRef = useRef<THREE.Mesh>(null);
  const mouthRef = useRef<THREE.Mesh>(null);
  const leftEyeRef = useRef<THREE.Mesh>(null);
  const rightEyeRef = useRef<THREE.Mesh>(null);
  const leftLidRef = useRef<THREE.Mesh>(null);
  const rightLidRef = useRef<THREE.Mesh>(null);
  const result = useMemo(() => createParametricHumanHeadGeometry(config.headTuning), [config.headTuning]);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({
    color: config.skinColor, roughness: 0.78, vertexColors: true,
  }), [config.skinColor]);
  const eye = useMemo(() => new THREE.MeshStandardMaterial({ color: config.eyeColor, roughness: 0.28 }), [config.eyeColor]);
  const hair = useMemo(() => new THREE.MeshStandardMaterial({ color: config.hairColor, roughness: 0.88 }), [config.hairColor]);
  const mouth = useMemo(() => new THREE.MeshStandardMaterial({ color: "#351b20", roughness: 0.9 }), []);
  const lid = useMemo(() => new THREE.MeshStandardMaterial({ color: config.skinColor, roughness: 0.85 }), [config.skinColor]);

  useEffect(() => {
    facial.expressions.set(config.expression, config.expressionIntensity);
    facial.lipSync.setViseme(config.viseme, config.visemeIntensity);
    facial.eyes.setGaze(config.gazeX, config.gazeY);
  }, [facial, config.expression, config.expressionIntensity, config.viseme, config.visemeIntensity, config.gazeX, config.gazeY]);

  useFrame((_, delta) => {
    const faceState = facial.update(delta, 0);
    const influences = headRef.current?.morphTargetInfluences;
    if (influences) {
      const visemes = faceState.visemes as VisemeWeights;
      influences[0] = Math.max(visemes.aa ?? 0, visemes.O ?? 0, visemes.E ?? 0, visemes.I ?? 0, visemes.U ?? 0) * 0.85;
      influences[1] = config.expression === "angry" || config.expression === "concerned" ? config.expressionIntensity * 0.7 : 0;
      influences[2] = config.expression === "happy" ? config.expressionIntensity * 0.55 : config.expression === "disgusted" ? config.expressionIntensity * 0.7 : 0;
      influences[3] = config.expression === "happy" ? config.expressionIntensity * 0.6 : 0;
      influences[4] = 0;
      influences[5] = 0;
      influences[6] = 0;
    }
    const eyePose = faceState.eyes as EyePose;
    const blinkScale = Math.max(0.06, 1 - eyePose.blink * 0.94);
    if (leftEyeRef.current) leftEyeRef.current.scale.y = blinkScale;
    if (rightEyeRef.current) rightEyeRef.current.scale.y = blinkScale;
    if (leftLidRef.current) leftLidRef.current.position.y = 0.082 - eyePose.blink * 0.018;
    if (rightLidRef.current) rightLidRef.current.position.y = 0.082 - eyePose.blink * 0.018;
    if (leftEyeRef.current) { leftEyeRef.current.position.x = -0.078 + eyePose.gazeX * 0.012; leftEyeRef.current.position.y = 0.075 + eyePose.gazeY * 0.01; }
    if (rightEyeRef.current) { rightEyeRef.current.position.x = 0.078 + eyePose.gazeX * 0.012; rightEyeRef.current.position.y = 0.075 + eyePose.gazeY * 0.01; }
    if (mouthRef.current) {
      const v = faceState.visemes as VisemeWeights;
      const opening = Math.max(v.aa ?? 0, (v.O ?? 0) * 0.8, (v.E ?? 0) * 0.48, (v.I ?? 0) * 0.3, (v.U ?? 0) * 0.35);
      mouthRef.current.scale.y = 0.12 + opening * 1.45;
      mouthRef.current.scale.x = 1 - (v.PP ?? 0) * 0.65;
    }
  });

  useEffect(() => () => { result.geometry.dispose(); result.overlayGeometry.dispose(); skin.dispose(); eye.dispose(); hair.dispose(); mouth.dispose(); lid.dispose(); }, [result, skin, eye, hair, mouth, lid]);

  return <group position={[0, 0.22, 0]}>
    <mesh ref={headRef} geometry={result.geometry} material={skin} castShadow receiveShadow />
    <mesh geometry={result.overlayGeometry} position={[0, 0, -0.001]}>
      <meshBasicMaterial color="#54a5ff" wireframe transparent opacity={0} />
    </mesh>
    {/* Procedural hair cap and side locks */}
    <mesh position={[0, 0.205, 0.005]} scale={[0.205, 0.105, 0.205]} material={hair} castShadow>
      <sphereGeometry args={[1, 32, 20]} />
    </mesh>
    <mesh position={[-0.185, 0.045, 0.005]} scale={[0.035, 0.13, 0.055]} material={hair}><sphereGeometry args={[1, 16, 12]} /></mesh>
    <mesh position={[0.185, 0.045, 0.005]} scale={[0.035, 0.13, 0.055]} material={hair}><sphereGeometry args={[1, 16, 12]} /></mesh>
    {/* Eyes, eyelids and mouth are separate procedural facial controls. */}
    <mesh ref={leftEyeRef} position={[-0.078, 0.075, -0.193]} material={eye}><sphereGeometry args={[0.027, 20, 14]} /></mesh>
    <mesh ref={rightEyeRef} position={[0.078, 0.075, -0.193]} material={eye}><sphereGeometry args={[0.027, 20, 14]} /></mesh>
    <mesh ref={leftLidRef} position={[-0.078, 0.082, -0.197]} scale={[0.033, 0.009, 0.009]} material={lid}><sphereGeometry args={[1, 16, 10]} /></mesh>
    <mesh ref={rightLidRef} position={[0.078, 0.082, -0.197]} scale={[0.033, 0.009, 0.009]} material={lid}><sphereGeometry args={[1, 16, 10]} /></mesh>
    <mesh ref={mouthRef} position={[0, -0.105, -0.201]} scale={[0.052, 0.12, 0.012]} material={mouth}><sphereGeometry args={[1, 24, 14]} /></mesh>
  </group>;
}

function HalfBodyAvatarModel({ config }: { config: ProceduralAvatarConfig }) {
  const facial = useMemo(() => new FacialRig(), []);
  const shirt = useMemo(() => new THREE.MeshStandardMaterial({ color: config.shirtColor, roughness: 0.86 }), [config.shirtColor]);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: config.skinColor, roughness: 0.8 }), [config.skinColor]);
  useEffect(() => () => { shirt.dispose(); skin.dispose(); }, [shirt, skin]);
  return <group position={[0, -0.28, 0]}>
    {/* The model intentionally ends at the lower chest: no pelvis or legs are generated. */}
    <mesh position={[0, -0.12, 0]} scale={[0.37, 0.38, 0.205]} material={shirt} castShadow receiveShadow>
      <sphereGeometry args={[1, 40, 28]} />
    </mesh>
    <mesh position={[0, 0.205, 0]} scale={[0.105, 0.19, 0.105]} material={skin} castShadow>
      <cylinderGeometry args={[0.09, 0.105, 0.34, 24]} />
    </mesh>
    <mesh position={[-0.29, 0.105, 0]} rotation={[0, 0, -0.22]} scale={[0.14, 0.22, 0.18]} material={shirt} castShadow><sphereGeometry args={[1, 24, 18]} /></mesh>
    <mesh position={[0.29, 0.105, 0]} rotation={[0, 0, 0.22]} scale={[0.14, 0.22, 0.18]} material={shirt} castShadow><sphereGeometry args={[1, 24, 18]} /></mesh>
    <AvatarHead config={config} facial={facial} />
  </group>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label style={{ display: "block", marginBottom: 10 }}>{label}<input type="color" value={value} onChange={e => onChange(e.target.value)} style={{ ...fieldStyle, height: 30 }} /></label>;
}

function RangeField({ label, value, min, max, step = 0.01, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return <label style={{ display: "block", marginBottom: 10 }}>{label}<span style={{ float: "right", color: "#aab4cf" }}>{value.toFixed(2)}</span><input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} style={fieldStyle} /></label>;
}

export interface ProceduralAvatarBuilderProps {
  initialConfig?: Partial<ProceduralAvatarConfig>;
  height?: number | string;
  onChange?: (config: ProceduralAvatarConfig) => void;
  onExport?: (config: ProceduralAvatarConfig) => void;
}

/** A head-and-upper-torso-only avatar builder; it never creates a full-body character. */
export function ProceduralAvatarBuilder({ initialConfig, height = 560, onChange, onExport }: ProceduralAvatarBuilderProps) {
  const [config, setConfig] = useState<ProceduralAvatarConfig>(() => ({
    ...DEFAULT_PROCEDURAL_AVATAR_CONFIG,
    ...initialConfig,
    headTuning: { ...DEFAULT_HEAD_FINE_TUNING, ...(initialConfig?.headTuning ?? {}) },
  }));
  const [activeTab, setActiveTab] = useState<"appearance" | "face" | "voice">("appearance");
  const update = (patch: Partial<ProceduralAvatarConfig>) => setConfig(current => {
    const next = { ...current, ...patch };
    onChange?.(next);
    return next;
  });
  const updateHead = (key: keyof HeadFineTuningParams, value: number) => update({ headTuning: { ...config.headTuning, [key]: value } });

  return <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(260px, 0.85fr)", gap: 12, width: "100%", color: "#eef0f7", fontFamily: "system-ui" }}>
    <section style={{ minWidth: 0, background: config.backgroundColor, borderRadius: 12, overflow: "hidden", border: "1px solid #34394a", position: "relative" }}>
      <div style={{ position: "absolute", zIndex: 2, top: 12, left: 14, padding: "6px 9px", background: "#080b13aa", borderRadius: 7, fontSize: 12 }}>AVATAR · TÓRAX PARA CIMA</div>
      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 0.48, -2.35], fov: 34 }}>
        <color attach="background" args={[config.backgroundColor]} />
        <ambientLight intensity={0.75} />
        <directionalLight position={[-3, 5, -4]} intensity={1.7} castShadow />
        <pointLight position={[2, 1, -2]} intensity={0.6} />
        <Environment preset="city" />
        <HalfBodyAvatarModel config={config} />
        <ContactShadows position={[0, -0.69, 0]} opacity={0.3} scale={2.5} blur={2.5} />
        <OrbitControls target={[0, 0.12, 0]} enablePan={false} minDistance={1.7} maxDistance={3.2} minPolarAngle={0.8} maxPolarAngle={2.15} />
      </Canvas>
      <div style={{ position: "absolute", bottom: 12, left: 14, fontSize: 12, color: "#c8cde0", background: "#080b13aa", padding: "6px 9px", borderRadius: 7 }}>Somente cabeça, pescoço, ombros e tórax superior</div>
    </section>
    <aside style={{ ...panelStyle, margin: 0, maxHeight: height, overflowY: "auto" }}>
      <h3 style={{ margin: "0 0 10px" }}>Avatar Builder</h3>
      <label style={{ display: "block", marginBottom: 12 }}>Nome do avatar<input value={config.name} onChange={e => update({ name: e.target.value })} style={{ ...inputStyle, marginTop: 5 }} /></label>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 14 }}>
        {(["appearance", "face", "voice"] as const).map(tab => <button key={tab} onClick={() => setActiveTab(tab)} style={{ flex: 1, padding: "8px 5px", border: 0, borderRadius: 7, background: activeTab === tab ? "#536dfe" : "#292d3b", color: "white" }}>{tab === "appearance" ? "Aparência" : tab === "face" ? "Rosto" : "Fala e expressões"}</button>)}
      </div>
      {activeTab === "appearance" && <>
        <ColorField label="Pele" value={config.skinColor} onChange={skinColor => update({ skinColor })} />
        <ColorField label="Cabelo" value={config.hairColor} onChange={hairColor => update({ hairColor })} />
        <ColorField label="Olhos" value={config.eyeColor} onChange={eyeColor => update({ eyeColor })} />
        <ColorField label="Roupa" value={config.shirtColor} onChange={shirtColor => update({ shirtColor })} />
        <ColorField label="Fundo" value={config.backgroundColor} onChange={backgroundColor => update({ backgroundColor })} />
      </>}
      {activeTab === "face" && <>
        <p style={{ color: "#aeb6ca", marginTop: 0 }}>Ajustes morfológicos da cabeça (3DMM).</p>
        <RangeField label="Largura craniana" value={config.headTuning.cranialWidth ?? 0} min={-1} max={1} onChange={v => updateHead("cranialWidth", v)} />
        <RangeField label="Altura craniana" value={config.headTuning.cranialHeight ?? 0} min={-1} max={1} onChange={v => updateHead("cranialHeight", v)} />
        <RangeField label="Largura da mandíbula" value={config.headTuning.jawWidth ?? 0} min={-1} max={1} onChange={v => updateHead("jawWidth", v)} />
        <RangeField label="Projeção do queixo" value={config.headTuning.chinProjection ?? 0} min={-1} max={1} onChange={v => updateHead("chinProjection", v)} />
        <RangeField label="Espessura do pescoço" value={config.headTuning.neckThickness ?? 0} min={-1} max={1} onChange={v => updateHead("neckThickness", v)} />
      </>}
      {activeTab === "voice" && <>
        <label style={{ display: "block", marginBottom: 10 }}>Expressão<select value={config.expression} onChange={e => update({ expression: e.target.value as FacialExpression })} style={{ ...inputStyle, marginTop: 5 }}>{["neutral","happy","sad","angry","surprised","fearful","disgusted","confident","concerned"].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
        <RangeField label="Intensidade da expressão" value={config.expressionIntensity} min={0} max={1} onChange={expressionIntensity => update({ expressionIntensity })} />
        <label style={{ display: "block", marginBottom: 10 }}>Visema<select value={config.viseme} onChange={e => update({ viseme: e.target.value as VisemeId })} style={{ ...inputStyle, marginTop: 5 }}>{["sil","PP","FF","TH","DD","kk","CH","SS","nn","RR","aa","E","I","O","U"].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
        <RangeField label="Intensidade da boca" value={config.visemeIntensity} min={0} max={1} onChange={visemeIntensity => update({ visemeIntensity })} />
        <RangeField label="Olhar horizontal" value={config.gazeX} min={-1} max={1} onChange={gazeX => update({ gazeX })} />
        <RangeField label="Olhar vertical" value={config.gazeY} min={-1} max={1} onChange={gazeY => update({ gazeY })} />
        <button onClick={() => update({ viseme: "sil", expression: "neutral", gazeX: 0, gazeY: 0 })} style={{ ...inputStyle, cursor: "pointer" }}>Resetar rosto</button>
      </>}
      <button onClick={() => onExport?.(config)} style={{ ...inputStyle, marginTop: 14, background: "#536dfe", border: 0, cursor: "pointer", fontWeight: 700 }}>Exportar configuração JSON</button>
      <button onClick={() => { const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = (config.name.trim() || "avatar").replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json"; a.click(); URL.revokeObjectURL(url); onExport?.(config); }} style={{ ...inputStyle, marginTop: 8, cursor: "pointer" }}>Baixar JSON</button>
    </aside>
  </div>;
}
