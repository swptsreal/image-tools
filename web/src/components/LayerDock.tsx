import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Folder,
  FolderMinus,
  FolderPlus,
  Lock,
  Scissors,
  Trash2,
  Unlock,
} from "lucide-react";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import {
  isBackground,
  layerTypeLabel,
  overlayName,
  type Layer,
  type LayerGroup,
  type OverlayLayer,
} from "../lib/layers";

/** Layer panel dùng chung cho mọi tool. */
export default function LayerDock() {
  const { active, setLayers, setGroups, setActiveLayerId, setMask } = useFiles();
  const { toolId } = useEditor();

  if (!active) return null;

  const layers = active.layers;
  const groups = active.groups;
  const selectedId = active.activeLayerId;
  const editMode = toolId === "edit";

  const selected = layers.find((layer) => layer.id === selectedId) ?? null;

  function updateOverlay(id: string, patch: Partial<OverlayLayer>) {
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
    );
  }

  function updateGroup(id: string, patch: Partial<LayerGroup>) {
    setGroups(
      active!.key,
      groups.map((group) => (group.id === id ? { ...group, ...patch } : group)),
    );
  }

  function move(id: string, delta: number) {
    const overlay = layers.find(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.id === id,
    );
    if (!overlay) return;
    const overlays = layers.filter((layer): layer is OverlayLayer => !isBackground(layer));
    const index = overlays.findIndex((layer) => layer.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= overlays.length) return;
    const next = [...overlays];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item!);
    setLayers(active!.key, next);
  }

  function duplicate(id: string) {
    const overlay = layers.find(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.id === id,
    );
    if (!overlay) return;
    const copy = {
      ...overlay,
      id: crypto.randomUUID(),
      x: (Number(overlay.x) || 0) + 12,
      y: (Number(overlay.y) || 0) + 12,
    } as OverlayLayer;
    if (overlay.type === "brush" && Array.isArray(overlay.points)) {
      copy.points = (overlay.points as { x: number; y: number }[]).map((point) => ({
        x: point.x + 12,
        y: point.y + 12,
      }));
    }
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .concat(copy),
    );
    setActiveLayerId(active!.key, copy.id);
  }

  function remove(id: string) {
    const overlay = layers.find(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.id === id,
    );
    if (!overlay) return;
    setLayers(
      active!.key,
      layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer) && layer.id !== id,
      ),
    );
    if (selectedId === id) setActiveLayerId(active!.key, null);
  }

  function addGroup() {
    const group: LayerGroup = {
      id: crypto.randomUUID(),
      name: `Nhóm ${groups.length + 1}`,
      collapsed: false,
      hidden: false,
      locked: false,
    };
    setGroups(active!.key, [...groups, group]);
  }

  function groupSelected() {
    if (!selected || isBackground(selected)) {
      addGroup();
      return;
    }
    const id = crypto.randomUUID();
    const group: LayerGroup = {
      id,
      name: `Nhóm ${groups.length + 1}`,
      collapsed: false,
      hidden: false,
      locked: false,
    };
    setGroups(active!.key, [...groups, group]);
    updateOverlay(selected.id, { groupId: id });
  }

  function ungroup() {
    if (!selected && !selectedId) return;
    if (selectedId && groups.some((group) => group.id === selectedId)) {
      const groupId = selectedId;
      setLayers(
        active!.key,
        layers
          .filter((layer): layer is OverlayLayer => !isBackground(layer))
          .map((layer) =>
            layer.groupId === groupId ? { ...layer, groupId: null } : layer,
          ),
      );
      setGroups(active!.key, groups.filter((group) => group.id !== groupId));
      return;
    }
    if (!selected) return;
    if (isBackground(selected)) return;
    const groupId = selected.groupId;
    const overlays = layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    setLayers(
      active!.key,
      overlays.map((layer) =>
        layer.groupId === groupId ? { ...layer, groupId: null } : layer,
      ),
    );
    if (groupId) {
      const remaining = overlays.filter(
        (layer) => layer.groupId === groupId && layer.id !== selected.id,
      );
      if (remaining.length === 0) {
        setGroups(active!.key, groups.filter((group) => group.id !== groupId));
      }
    }
  }

  function deleteGroup(groupId: string) {
    setLayers(
      active!.key,
      layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer) && layer.groupId !== groupId,
      ),
    );
    setGroups(active!.key, groups.filter((group) => group.id !== groupId));
  }

  const ordered = [...layers].reverse();
  const ungrouped = ordered.filter(
    (layer) => !layer.groupId || !groups.some((group) => group.id === layer.groupId),
  );

  return (
    <div className="layers-panel layer-dock">
      <div className="layers-head">
        <span>Lớp</span>
        <span>{layers.length}</span>
      </div>

      <div className="layers-list">
        {groups.map((group) => {
          const children = ordered.filter((layer) => layer.groupId === group.id);
          return (
            <div key={group.id} className="layer-group">
              <div
                className={`layer-group-head${selectedId === group.id ? " selected" : ""}`}
                onClick={() => setActiveLayerId(active.key, group.id)}
              >
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateGroup(group.id, { hidden: !group.hidden });
                  }}
                  aria-label={group.hidden ? "Hiện nhóm" : "Ẩn nhóm"}
                >
                  {group.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateGroup(group.id, { collapsed: !group.collapsed });
                  }}
                  aria-label={group.collapsed ? "Mở nhóm" : "Thu gọn nhóm"}
                >
                  {group.collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                </button>
                <Folder size={13} />
                <span className="layer-name">{group.name}</span>
                <span className="layer-count">{children.length}</span>
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateGroup(group.id, { locked: !group.locked });
                  }}
                  aria-label={group.locked ? "Mở khoá nhóm" : "Khoá nhóm"}
                >
                  {group.locked ? <Lock size={12} /> : <Unlock size={12} />}
                </button>
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteGroup(group.id);
                  }}
                  aria-label="Xoá nhóm"
                >
                  <Trash2 size={12} />
                </button>
              </div>
              {!group.collapsed &&
                children.map((layer) => renderRow(layer, true))}
            </div>
          );
        })}
        {ungrouped.map((layer) => renderRow(layer, false))}
      </div>

      <div className="layers-actions">
        {editMode && (
          <>
            <button
              type="button"
              className="zoom-btn"
              onClick={groupSelected}
              title="Nhóm lớp đang chọn"
              aria-label="Nhóm lớp"
            >
              <FolderPlus size={14} />
            </button>
            <button
              type="button"
              className="zoom-btn"
              onClick={ungroup}
              title="Bỏ nhóm"
              aria-label="Bỏ nhóm"
              disabled={!selected || isBackground(selected)}
            >
              <FolderMinus size={14} />
            </button>
            <span className="layers-spacer" />
          </>
        )}
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && duplicate(selected.id)}
          title="Nhân bản lớp"
          aria-label="Nhân bản lớp"
          disabled={!selected || isBackground(selected)}
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && move(selected.id, 1)}
          title="Đưa lên"
          aria-label="Đưa lên"
          disabled={!selected || isBackground(selected)}
        >
          <ChevronUp size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && move(selected.id, -1)}
          title="Đưa xuống"
          aria-label="Đưa xuống"
          disabled={!selected || isBackground(selected)}
        >
          <ChevronDown size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && remove(selected.id)}
          title="Xoá lớp"
          aria-label="Xoá lớp"
          disabled={!selected || isBackground(selected)}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );

  function renderRow(layer: Layer, child: boolean) {
    const overlay = isBackground(layer) ? null : (layer as OverlayLayer);
    const name = isBackground(layer) ? "Background" : overlayName(layer);
    return (
      <div
        key={layer.id}
        className={`layer-row${selectedId === layer.id ? " selected" : ""}${
          child ? " child" : ""
        }`}
        onClick={() => setActiveLayerId(active!.key, layer.id)}
      >
        <button
          type="button"
          className="layer-eye"
          onClick={(e) => {
            e.stopPropagation();
            if (isBackground(layer)) return;
            updateOverlay(layer.id, { hidden: !layer.hidden });
          }}
          aria-label={layer.hidden ? "Hiện lớp" : "Ẩn lớp"}
          disabled={isBackground(layer)}
        >
          {layer.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>

        <span className="layer-thumb">
          {isBackground(layer) && <span className="layer-bg">BG</span>}
          {overlay?.type === "text" && "T"}
          {overlay?.type === "logo" && (
            <img src={String(overlay.url ?? "")} alt="" />
          )}
          {overlay?.type === "shape" && (
            <span
              className="layer-swatch"
              style={{
                background: String(overlay.fill ?? "transparent"),
                borderColor: String(overlay.stroke ?? "transparent"),
              }}
            />
          )}
          {overlay?.type === "sticker" && "★"}
          {overlay?.type === "brush" && (
            <span
              className="layer-swatch"
              style={{ background: String(overlay.color ?? "#f97316") }}
            />
          )}
        </span>

        <span className="layer-name">{name}</span>
        {isBackground(layer) && layer.maskUrl && (
          <button
            type="button"
            className="mask-chip"
            title="Bỏ mask xoá nền, khôi phục ảnh gốc"
            onClick={(e) => {
              e.stopPropagation();
              setMask(active!.key, undefined, "Bỏ mask xoá nền");
            }}
          >
            <Scissors size={10} /> Mask
          </button>
        )}
        <span className="layer-type">{layerTypeLabel(layer)}</span>

        <button
          type="button"
          className="layer-eye"
          onClick={(e) => {
            e.stopPropagation();
            if (isBackground(layer)) return;
            updateOverlay(layer.id, { locked: !layer.locked });
          }}
          aria-label={layer.locked ? "Mở khoá" : "Khoá lớp"}
          disabled={isBackground(layer)}
        >
          {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
        </button>
      </div>
    );
  }
}
