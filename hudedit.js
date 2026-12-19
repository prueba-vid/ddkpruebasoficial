// --- js/hudedit.js ---

const DEFAULT_KEYBINDS = {
    MOVE_UP: 'KeyW',
    MOVE_DOWN: 'KeyS',
    MOVE_LEFT: 'KeyA',
    MOVE_RIGHT: 'KeyD',
    HIT: 'KeyQ',
    DASH: 'KeyF',
    BLOCK: 'KeyX',
    SPEC: 'KeyE',
    JUMP: 'Space',
    ULTI: 'KeyG'
};

const KEYBIND_STORAGE_KEY = 'hud_keybinds_v1';

const ELEMENT_TO_ACTION = {
    hitBtn: 'HIT',
    dashBtn: 'DASH',
    blockBtn: 'BLOCK',
    specBtn: 'SPEC',
    jumpBtn: 'JUMP',
    ultiBtn: 'ULTI'
};

const ACTION_LABELS = {
    MOVE_UP: 'Mover Arriba',
    MOVE_DOWN: 'Mover Abajo',
    MOVE_LEFT: 'Mover Izquierda',
    MOVE_RIGHT: 'Mover Derecha',
    HIT: 'Hit',
    DASH: 'Dash',
    BLOCK: 'Block',
    SPEC: 'Spec',
    JUMP: 'Jump',
    ULTI: 'Ulti'
};

function loadKeybinds() {
    try {
        const raw = localStorage.getItem(KEYBIND_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_KEYBINDS };
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_KEYBINDS, ...(parsed || {}) };
    } catch (_) {
        return { ...DEFAULT_KEYBINDS };
    }
}

function saveKeybinds(binds) {
    try {
        localStorage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(binds));
    } catch (_) {}
}

function formatKeyCode(code) {
    if (!code) return '---';
    if (code === 'Space') return 'SPACE';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
    if (code === 'ArrowUp') return '↑';
    if (code === 'ArrowDown') return '↓';
    if (code === 'ArrowLeft') return '←';
    if (code === 'ArrowRight') return '→';
    if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
    if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
    if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
    return code.toUpperCase();
}

let currentKeybinds = loadKeybinds();

window.HUDKeybinds = {
    defaults: { ...DEFAULT_KEYBINDS },
    getAll() {
        return { ...currentKeybinds };
    },
    get(action) {
        return currentKeybinds[action] || DEFAULT_KEYBINDS[action];
    },
    set(action, code) {
        if (!Object.prototype.hasOwnProperty.call(DEFAULT_KEYBINDS, action) || !code) return;
        const prevAction = Object.keys(currentKeybinds).find(k => k !== action && currentKeybinds[k] === code);
        const oldCode = currentKeybinds[action];
        currentKeybinds[action] = code;
        if (prevAction) {
            currentKeybinds[prevAction] = oldCode;
        }
        saveKeybinds(currentKeybinds);
        if (window.HUDEditor && typeof window.HUDEditor.renderKeybindButtons === 'function') {
            window.HUDEditor.renderKeybindButtons();
        }
    },
    reset() {
        currentKeybinds = { ...DEFAULT_KEYBINDS };
        saveKeybinds(currentKeybinds);
        if (window.HUDEditor && typeof window.HUDEditor.renderKeybindButtons === 'function') {
            window.HUDEditor.renderKeybindButtons();
        }
    },
    format: formatKeyCode,
    getActionForEvent(e) {
        const code = e.code || '';
        const key = (e.key || '').toLowerCase();

        const matchByCode = (targetCode) => {
            if (!targetCode) return false;
            if (code === targetCode) return true;
            if (targetCode === 'Space' && key === ' ') return true;
            if (targetCode.startsWith('Key') && key === targetCode.slice(3).toLowerCase()) return true;
            return false;
        };

        if (matchByCode(currentKeybinds.MOVE_UP) || code === 'ArrowUp' || key === 'arrowup') return { type: 'move', dir: 'up' };
        if (matchByCode(currentKeybinds.MOVE_DOWN) || code === 'ArrowDown' || key === 'arrowdown') return { type: 'move', dir: 'down' };
        if (matchByCode(currentKeybinds.MOVE_LEFT) || code === 'ArrowLeft' || key === 'arrowleft') return { type: 'move', dir: 'left' };
        if (matchByCode(currentKeybinds.MOVE_RIGHT) || code === 'ArrowRight' || key === 'arrowright') return { type: 'move', dir: 'right' };

        if (matchByCode(currentKeybinds.HIT)) return { type: 'action', action: 'HIT' };
        if (matchByCode(currentKeybinds.DASH)) return { type: 'action', action: 'DASH' };
        if (matchByCode(currentKeybinds.BLOCK)) return { type: 'action', action: 'BLOCK' };
        if (matchByCode(currentKeybinds.SPEC)) return { type: 'action', action: 'SPEC' };
        if (matchByCode(currentKeybinds.JUMP)) return { type: 'action', action: 'JUMP' };
        if (matchByCode(currentKeybinds.ULTI)) return { type: 'action', action: 'ULTI' };

        return null;
    }
};

window.HUDEditor = {
    draggableIds: ['dashBtn', 'hitBtn', 'blockBtn', 'specBtn', 'jumpBtn', 'ultiBtn'],
    selectedElement: null,
    isDragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    listeningAction: null,

    init() {
        this.draggables = this.draggableIds.map(id => document.getElementById(id)).filter(Boolean);
        this.createControlPanel();
        this.bindEvents();
        this.loadSavedPositions();
    },

    createControlPanel() {
        const panel = document.createElement('div');
        panel.id = 'hudScaleControlPanel';
        panel.style.cssText = `
            position: fixed; top: 15px; left: 50%; transform: translateX(-50%);
            background: rgba(20, 20, 31, 0.96); border: 1px solid rgba(255, 215, 0, 0.65);
            border-radius: 12px; padding: 10px 16px; display: none; flex-direction: column; gap: 10px;
            z-index: 10001; color: white; font-size: 12px; font-weight: bold;
            box-shadow: 0 4px 18px rgba(0,0,0,0.65); max-width: 94vw;
        `;
        panel.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:center; gap:14px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:6px;">
                    <span>Tamaño:</span>
                    <input type="range" id="hudScaleInputSlider" min="0.5" max="2.0" step="0.05" value="1.0" style="width:80px; accent-color:#ffd700; cursor:pointer;">
                    <span id="hudScaleInputVal" style="width:38px;">100%</span>
                </div>
                <div style="width:1px; height:20px; background:rgba(255,255,255,0.2);"></div>
                <div style="display:flex; align-items:center; gap:6px;">
                    <span>Opacidad:</span>
                    <input type="range" id="hudOpacityInputSlider" min="0.0" max="1.0" step="0.05" value="1.0" style="width:80px; accent-color:#ffd700; cursor:pointer;">
                    <span id="hudOpacityInputVal" style="width:38px;">100%</span>
                </div>
            </div>
            <div style="border-top:1px solid rgba(255,255,255,0.16); padding-top:8px; display:flex; flex-direction:column; gap:6px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <span style="color:#ffd700; font-size:11px;">Teclas (Clic para cambiar · ESC cancela)</span>
                    <button type="button" id="hudResetKeysBtn" class="hud-keybind-reset">Reset teclas</button>
                </div>
                <div id="hudKeybindsGrid" class="hud-keybinds-grid"></div>
            </div>
        `;
        document.body.appendChild(panel);

        this.panel = panel;
        this.scaleSlider = document.getElementById('hudScaleInputSlider');
        this.scaleVal = document.getElementById('hudScaleInputVal');
        this.opacitySlider = document.getElementById('hudOpacityInputSlider');
        this.opacityVal = document.getElementById('hudOpacityInputVal');
        this.keybindsGrid = document.getElementById('hudKeybindsGrid');
        this.resetKeysBtn = document.getElementById('hudResetKeysBtn');

        this.renderKeybindButtons();
    },

    renderKeybindButtons() {
        if (!this.keybindsGrid) return;
        const selectedAction = this.selectedElement ? ELEMENT_TO_ACTION[this.selectedElement.id] : null;
        const actionsOrder = [
            'MOVE_UP', 'MOVE_DOWN', 'MOVE_LEFT', 'MOVE_RIGHT',
            'HIT', 'DASH', 'BLOCK', 'SPEC', 'JUMP', 'ULTI'
        ];

        this.keybindsGrid.innerHTML = actionsOrder.map(action => {
            const isSelected = selectedAction === action;
            const isListening = this.listeningAction === action;
            const label = ACTION_LABELS[action];
            const keyText = isListening ? '...' : formatKeyCode(currentKeybinds[action]);
            return `
                <button type="button"
                    class="hud-keybind-btn ${isSelected ? 'selected' : ''} ${isListening ? 'listening' : ''}"
                    data-action="${action}"
                    title="${label}">
                    <span class="kb-label">${label}</span>
                    <span class="kb-code">${keyText}</span>
                </button>
            `;
        }).join('');

        this.keybindsGrid.querySelectorAll('.hud-keybind-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const action = btn.getAttribute('data-action');
                this.listeningAction = (this.listeningAction === action) ? null : action;
                this.renderKeybindButtons();
            });
        });
    },

    bindEvents() {
        if (this.resetKeysBtn) {
            this.resetKeysBtn.addEventListener('click', e => {
                e.stopPropagation();
                this.listeningAction = null;
                window.HUDKeybinds.reset();
            });
        }

        window.addEventListener('keydown', e => {
            if (!this.listeningAction) return;
            e.preventDefault();
            e.stopPropagation();

            if (e.code === 'Escape') {
                this.listeningAction = null;
                this.renderKeybindButtons();
                return;
            }

            const code = e.code || '';
            if (!code) return;

            window.HUDKeybinds.set(this.listeningAction, code);
            this.listeningAction = null;
            this.renderKeybindButtons();
        }, true);

        if (this.scaleSlider) {
            this.scaleSlider.addEventListener('input', e => {
                if (!this.selectedElement) return;
                const val = parseFloat(e.target.value);
                this.applyScale(this.selectedElement, val);
                this.scaleVal.textContent = `${Math.round(val * 100)}%`;
                this.saveState(this.selectedElement);
            });
        }

        if (this.opacitySlider) {
            this.opacitySlider.addEventListener('input', e => {
                if (!this.selectedElement) return;
                const val = parseFloat(e.target.value);
                this.applyOpacity(this.selectedElement, val);
                this.opacityVal.textContent = `${Math.round(val * 100)}%`;
                this.saveState(this.selectedElement);
            });
        }

        this.draggables.forEach(el => {
            el.addEventListener('pointerdown', e => {
                if (!window.GameConfig || !window.GameConfig.hudEditing) return;

                if (this.selectedElement && this.selectedElement !== el) {
                    this.selectedElement.style.outline = 'none';
                }

                this.selectedElement = el;
                this.selectedElement.style.outline = '2px solid #ffd700';

                this.updatePanelValues(this.selectedElement);
                this.panel.style.display = 'flex';
                this.renderKeybindButtons();

                this.isDragging = true;
                const rect = el.getBoundingClientRect();
                this.dragOffsetX = e.clientX - rect.left;
                this.dragOffsetY = e.clientY - rect.top;

                el.setPointerCapture(e.pointerId);
                e.stopPropagation();
            });

            el.addEventListener('pointermove', e => {
                if (!this.isDragging || this.selectedElement !== el) return;

                let newLeft = e.clientX - this.dragOffsetX;
                let newTop = e.clientY - this.dragOffsetY;

                const rect = el.getBoundingClientRect();
                newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - rect.width));
                newTop = Math.max(0, Math.min(newTop, window.innerHeight - rect.height));

                el.style.position = 'fixed';
                el.style.left = `${newLeft}px`;
                el.style.top = `${newTop}px`;
            });

            el.addEventListener('pointerup', e => {
                if (!this.isDragging || this.selectedElement !== el) return;
                this.isDragging = false;
                el.releasePointerCapture(e.pointerId);
                this.saveState(el);
            });
        });
    },

    setEditingMode(enabled) {
        this.draggables.forEach(el => el.classList.toggle('hud-editing', enabled));
        this.listeningAction = null;
        if (!enabled) {
            if (this.panel) this.panel.style.display = 'none';
            if (this.selectedElement) {
                this.selectedElement.style.outline = 'none';
                this.selectedElement = null;
            }
        } else if (this.panel) {
            this.panel.style.display = 'flex';
            this.renderKeybindButtons();
        }
    },

    resetHUD() {
        this.draggableIds.forEach(id => localStorage.removeItem(`hud_pos_${id}`));
        this.draggables.forEach(el => {
            el.style.position = ''; el.style.left = ''; el.style.top = ''; el.style.transform = ''; el.style.opacity = '1';
            el.style.removeProperty('--hud-scale'); el.dataset.scale = '1.0'; el.dataset.opacity = '1.0';
            el.style.outline = 'none';
        });
        this.listeningAction = null;
        window.HUDKeybinds.reset();
        if (this.panel && (!window.GameConfig || !window.GameConfig.hudEditing)) {
            this.panel.style.display = 'none';
        }
        this.selectedElement = null;
        this.renderKeybindButtons();
    },

    applyScale(el, scale) {
        el.dataset.scale = scale;
        el.style.setProperty('--hud-scale', scale);
        el.style.transform = `scale(${scale})`;
    },

    applyOpacity(el, opacity) {
        el.dataset.opacity = opacity;
        el.style.opacity = opacity;
    },

    saveState(el) {
        if (!el) return;
        const data = {
            left: el.style.left,
            top: el.style.top,
            scale: el.dataset.scale || '1.0',
            opacity: el.dataset.opacity || '1.0'
        };
        localStorage.setItem(`hud_pos_${el.id}`, JSON.stringify(data));
    },

    updatePanelValues(el) {
        const curScale = parseFloat(el.dataset.scale || '1.0');
        const curOpacity = parseFloat(el.dataset.opacity || '1.0');

        this.scaleSlider.value = curScale;
        this.scaleVal.textContent = `${Math.round(curScale * 100)}%`;

        this.opacitySlider.value = curOpacity;
        this.opacityVal.textContent = `${Math.round(curOpacity * 100)}%`;
    },

    loadSavedPositions() {
        this.draggableIds.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;

            const savedData = localStorage.getItem(`hud_pos_${id}`);
            if (savedData) {
                try {
                    const data = JSON.parse(savedData);
                    if (data.left && data.top) {
                        el.style.position = 'fixed';
                        el.style.left = data.left;
                        el.style.top = data.top;
                    }
                    if (data.scale) this.applyScale(el, parseFloat(data.scale));
                    if (data.opacity) this.applyOpacity(el, parseFloat(data.opacity));
                } catch (err) {
                    console.error("Error al cargar posición del HUD:", err);
                }
            }
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.HUDEditor.init();
});

