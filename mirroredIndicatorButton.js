/*
Copyright (C) 2014  spin83

This program is free software; you can redistribute it and/or
modify it under the terms of the GNU General Public License
as published by the Free Software Foundation; either version 2
of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program; if not, visit https://www.gnu.org/licenses/.
*/

import St from 'gi://St';
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

// Lightweight mirrored indicator that visually clones an existing indicator
// (e.g., Vitals) from the main panel and opens its menu anchored to this button.
export const MirroredIndicatorButton = GObject.registerClass(
class MirroredIndicatorButton extends PanelMenu.Button {
    _init(panel, role) {
        super._init(0.0, null, false);

        this._role = role;
        this._panel = panel;

        if (role === 'activities') {
            this._initActivitiesButton();
        } else {
            this._initGenericIndicator(role);
        }
    }

    _initActivitiesButton() {
        // Create the activities indicator with workspace dots like main panel
        this.accessible_role = Atk.Role.TOGGLE_BUTTON;
        this.name = 'mmPanelActivities';
        this.add_style_class_name('panel-button');
        this.add_style_class_name('mm-activities');
        
        // Set up for full height hover
        this.y_expand = true;
        this.y_align = Clutter.ActorAlign.FILL;

        // Container for workspace dots - centered vertically
        this._workspaceDotsBox = new St.BoxLayout({
            style_class: 'workspace-dots',
            y_align: Clutter.ActorAlign.CENTER,
            x_align: Clutter.ActorAlign.CENTER,
            y_expand: true,
        });

        this.add_child(this._workspaceDotsBox);
        this.label_actor = this._workspaceDotsBox;

        // Store workspace manager reference first
        this._workspaceManager = global.workspace_manager;

        // Build initial workspace dots
        this._updateWorkspaceDots();

        // Connect to workspace changes
        this._activeWsChangedId = this._workspaceManager.connect('active-workspace-changed', 
            this._updateWorkspaceDots.bind(this));
        this._nWorkspacesChangedId = this._workspaceManager.connect('notify::n-workspaces',
            this._updateWorkspaceDots.bind(this));

        // Sync with overview state
        this._showingId = Main.overview.connect('showing', () => {
            this.add_style_pseudo_class('overview');
            this.add_accessible_state(Atk.StateType.CHECKED);
        });
        
        this._hidingId = Main.overview.connect('hiding', () => {
            this.remove_style_pseudo_class('overview');
            this.remove_accessible_state(Atk.StateType.CHECKED);
        });

        this._sourceIndicator = null;
    }

    _updateWorkspaceDots() {
        if (!this._workspaceDotsBox || !this._workspaceManager)
            return;
            
        // Remove existing dots
        this._workspaceDotsBox.remove_all_children();

        const nWorkspaces = this._workspaceManager.n_workspaces;
        const activeIndex = this._workspaceManager.get_active_workspace_index();

        for (let i = 0; i < nWorkspaces; i++) {
            const isActive = (i === activeIndex);
            const dot = new St.Widget({
                style_class: isActive ? 'workspace-dot active' : 'workspace-dot',
                width: isActive ? 34 : 7,
                height: isActive ? 8 : 7,
                style: `border-radius: 6px; background-color: rgba(255, 255, 255, ${isActive ? '1' : '0.5'}); margin: 0 2px;`,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._workspaceDotsBox.add_child(dot);
        }
    }

    _initGenericIndicator(role) {
        this._sourceIndicator = Main.panel.statusArea[role] || null;

        // Write to file for debugging
        try {
            const Gio = imports.gi.Gio;
            const file = Gio.File.new_for_path('/tmp/mmbar-init.log');
            const stream = file.append_to(Gio.FileCreateFlags.NONE, null);
            stream.write_all(`initGeneric role: ${role}, hasSource: ${!!this._sourceIndicator}\n`, null);
            stream.close(null);
        } catch (e) {}

        if (this._sourceIndicator) {
            this._createIndicatorClone();
        } else {
            this._createFallbackIcon();
        }
    }

    _shouldSkipIndicator() {
        try {
            // Skip indicators that are not visible on the main panel
            if (!this._sourceIndicator.visible) return true;

            const sourceChild = this._sourceIndicator.get_first_child();
            if (!sourceChild) return true;

            // Check if the indicator has any meaningful visible content
            let hasVisibleContent = false;
            let hasEllipsis = false;

            const checkContent = (actor) => {
                // Skip invisible actors
                if (!actor.visible) return;

                if (actor instanceof St.Label) {
                    const text = actor.get_text();
                    if (text === '...' || text === '…') {
                        hasEllipsis = true;
                    } else if (text && text.trim() !== '') {
                        hasVisibleContent = true;
                    }
                }

                // Check for icons (St.Icon is common in indicators)
                if (actor.constructor && actor.constructor.name === 'StIcon') {
                    if (actor.visible && (actor.icon_name || actor.gicon)) {
                        hasVisibleContent = true;
                    }
                }

                // Check children recursively
                if (actor.get_children) {
                    for (const child of actor.get_children()) {
                        checkContent(child);
                    }
                }
            };

            checkContent(sourceChild);

            // Skip if only content is '...' or no content at all
            if (hasEllipsis && !hasVisibleContent) return true;
            if (!hasVisibleContent && !hasEllipsis) return true;

            return false;
        } catch (e) {
            return false;
        }
    }

    _createIndicatorClone() {
        try {
            const sourceChild = this._sourceIndicator.get_first_child();

            // Handle appindicators FIRST, before any other checks
            if (this._role.startsWith('appindicator-') || this._role.includes('StatusNotifierItem')) {
                this.add_style_class_name('mm-appindicator');
                this.y_expand = false;
                this._createAppIndicatorClone(this, sourceChild);
                return;
            }

            if (sourceChild && sourceChild instanceof St.BoxLayout) {
                // For dateMenu, create a real label (not a clone) for independent hover
                if (this._role === 'dateMenu' && this._sourceIndicator._clockDisplay) {
                    // Create clock label directly - no extra container
                    const clockDisplay = new St.Label({
                        style_class: 'clock',
                        y_align: Clutter.ActorAlign.CENTER,
                        y_expand: true,
                    });
                    
                    const updateClock = () => {
                        if (this._sourceIndicator._clockDisplay) {
                            clockDisplay.text = this._sourceIndicator._clockDisplay.text;
                        }
                    };
                    
                    updateClock();
                    
                    // Remove existing timeout before creating new one
                    if (this._clockUpdateId) {
                        GLib.source_remove(this._clockUpdateId);
                        this._clockUpdateId = null;
                    }
                    
                    this._clockUpdateId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                        updateClock();
                        return GLib.SOURCE_CONTINUE;
                    });
                    
                    this.add_child(clockDisplay);
                    this._clockDisplay = clockDisplay;
                } else {
                    // For quickSettings, use FILL to match panel height
                    if (this._role === 'quickSettings') {
                        this.add_style_class_name('mm-quick-settings');
                        this.y_expand = true;
                        this.y_align = Clutter.ActorAlign.FILL;
                        const container = new St.BoxLayout({
                            style_class: 'mm-quick-settings-box',
                            y_align: Clutter.ActorAlign.FILL,
                            y_expand: true,
                        });
                        this._createQuickSettingsClone(container, sourceChild);
                        this.add_child(container);
                    } else if (this._role === 'favorites-menu' || this._role.includes('favorites') || this._role.includes('favorite-apps')) {
                        // For favorites-menu and favorite-apps-menu extensions, use FILL to prevent icon shrinking
                        this.add_style_class_name('mm-favorites-menu');
                        this.y_expand = true;
                        this.y_align = Clutter.ActorAlign.FILL;
                        const container = new St.BoxLayout({
                            style_class: 'mm-favorites-menu-box',
                            y_align: Clutter.ActorAlign.FILL,
                            y_expand: true,
                        });
                        this._createFillClone(container, sourceChild);
                        this.add_child(container);
                    } else {
                        // For other indicators, use clone approach
                        // Container is FILL to get full-height hover, but clone inside is centered
                        const container = new St.BoxLayout({
                            style_class: sourceChild.get_style_class_name() || 'panel-status-menu-box',
                            y_align: Clutter.ActorAlign.FILL,
                            y_expand: true,
                        });
                        this._createSimpleClone(container, sourceChild);
                        this.add_child(container);
                    }
                }
            } else {
                this._createSimpleClone(this, sourceChild);
            }
        } catch (e) {
            console.error('[Multi Monitors Add-On] Failed to create mirrored indicator:', String(e));
            this._createFallbackIcon();
        }
    }

    _createClockDisplay(container) {
        const clockDisplay = new St.Label({
            style_class: 'clock',
            y_align: Clutter.ActorAlign.CENTER,
        });
        
        const updateClock = () => {
            if (this._sourceIndicator._clockDisplay) {
                clockDisplay.text = this._sourceIndicator._clockDisplay.text;
            }
        };
        
        updateClock();
        
        // Remove existing timeout before creating new one
        if (this._clockUpdateId) {
            GLib.source_remove(this._clockUpdateId);
            this._clockUpdateId = null;
        }
        
        this._clockUpdateId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            updateClock();
            return GLib.SOURCE_CONTINUE;
        });
        
        container.add_child(clockDisplay);
        this._clockDisplay = clockDisplay;
    }

    _createSimpleClone(parent, source) {
        const clone = new Clutter.Clone({
            source: source,
            y_align: Clutter.ActorAlign.CENTER,
            y_expand: false,
        });

        parent.add_child(clone);
    }

    _createAppIndicatorClone(parent, source) {
        // For appindicators, find the icon and create a new one instead of cloning
        let iconCreated = false;

        const findIcon = (actor) => {
            if (iconCreated) return;

            // Check if this is an St.Icon
            if (actor instanceof St.Icon) {
                const gicon = actor.gicon;
                const iconName = actor.icon_name;

                if (gicon || iconName) {
                    // Create the actual icon on the stage
                    const icon = new St.Icon({
                        gicon: gicon,
                        icon_name: iconName,
                        icon_size: 16,
                    });

                    // Add directly to stage (outside panel hierarchy)
                    global.stage.add_child(icon);

                    const texture = icon;

                    // Position the overlay to match the button
                    const button = this;
                    const panel = this._panel;
                    const updatePosition = () => {
                        if (!button.get_stage()) return;
                        const [x, y] = button.get_transformed_position();
                        const [w, h] = button.get_transformed_size();

                        // Get the monitor this panel is on
                        const monitorIndex = panel.monitorIndex;
                        const monitor = Main.layoutManager.monitors[monitorIndex];

                        // Icon should be at monitor.y + offset
                        const iconY = Math.round(monitor.y + 15);

                        // Center horizontally in button
                        texture.set_position(
                            Math.round(x + (w - 16) / 2),
                            iconY
                        );
                    };

                    // Update position on allocations
                    this._appIndicatorOverlay = texture;
                    this._positionUpdateId = this.connect('notify::allocation', updatePosition);

                    // Initial position after a short delay
                    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
                        updatePosition();
                        return GLib.SOURCE_REMOVE;
                    });

                    iconCreated = true;
                    return;
                }
            }

            // Recurse into children
            if (actor.get_children) {
                for (const child of actor.get_children()) {
                    findIcon(child);
                    if (iconCreated) return;
                }
            }
        };

        findIcon(source);

        // Fallback to clone if no icon found
        if (!iconCreated) {
            const clone = new Clutter.Clone({
                source: source,
            });
            parent.add_child(clone);
        }
    }

    _createQuickSettingsClone(parent, source) {
        // For quick settings (system tray), use FILL to match panel height
        const clone = new Clutter.Clone({
            source: source,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
        });

        parent.add_child(clone);
        this._quickSettingsClone = clone;
    }

    _createFillClone(parent, source) {
        // For indicators that need full height (favorites-menu, etc.)
        const clone = new Clutter.Clone({
            source: source,
            y_align: Clutter.ActorAlign.FILL,
            y_expand: true,
        });

        parent.add_child(clone);
    }

    _createFallbackIcon() {
        const label = new St.Label({
            text: '⚙',
            y_align: Clutter.ActorAlign.CENTER
        });
        this.add_child(label);
    }

    vfunc_button_press_event(buttonEvent) {
        this._onButtonPress();
        return Clutter.EVENT_STOP;
    }

    vfunc_event(event) {
        if (event.type() === Clutter.EventType.BUTTON_PRESS) {
            return this.vfunc_button_press_event(event);
        }
        return super.vfunc_event(event);
    }

    _onButtonPress() {
        try {
            if (this._role === 'activities') {
                Main.overview.toggle();
                return Clutter.EVENT_STOP;
            }
            
            // Check for standard menu first
            if (this._sourceIndicator && this._sourceIndicator.menu) {
                return this._openMirroredMenu();
            }
            
            // Handle extensions with custom popup menus (like favorite-apps-menu@venovar)
            // These extensions have _popupFavoriteAppsMenu or similar custom menus
            if (this._sourceIndicator) {
                // Try to find and open custom popup menus
                const customMenus = [
                    '_popupFavoriteAppsMenu',
                    '_popupPowerItemsMenu', 
                    '_popup',
                    '_popupMenu'
                ];
                
                for (const menuName of customMenus) {
                    if (this._sourceIndicator[menuName] && typeof this._sourceIndicator[menuName].toggle === 'function') {
                        return this._openCustomPopupMenu(this._sourceIndicator[menuName]);
                    }
                }
                
                // If no menu found, try to emit a button press on the source indicator
                // This allows the source indicator to handle the click itself
                if (typeof this._sourceIndicator.vfunc_button_press_event === 'function' ||
                    typeof this._sourceIndicator.emit === 'function') {
                    return this._forwardClickToSource();
                }
            }
        } catch (e) {
            console.error('[Multi Monitors Add-On] Error opening mirrored menu:', String(e), e.stack);
        }

        return Clutter.EVENT_PROPAGATE;
    }

    _forwardClickToSource() {
        // Forward the click to the source indicator
        // This makes the source indicator handle the click as if it was clicked directly
        try {
            this.add_style_pseudo_class('active');
            
            // Emit button-press-event on the source
            const event = Clutter.get_current_event();
            if (event && this._sourceIndicator.emit) {
                this._sourceIndicator.emit('button-press-event', event);
            }
            
            // Also try button-release-event which some extensions use
            if (event && this._sourceIndicator.emit) {
                // Clean up any existing timeout before creating a new one
                if (this._forwardClickTimeoutId) {
                    GLib.source_remove(this._forwardClickTimeoutId);
                    this._forwardClickTimeoutId = null;
                }
                this._forwardClickTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                    try {
                        this._sourceIndicator.emit('button-release-event', event);
                    } catch (_e) {}
                    this.remove_style_pseudo_class('active');
                    this._forwardClickTimeoutId = null;
                    return GLib.SOURCE_REMOVE;
                });
            }
            
            return Clutter.EVENT_STOP;
        } catch (e) {
            console.error('[Multi Monitors Add-On] Error forwarding click:', String(e));
            return Clutter.EVENT_PROPAGATE;
        }
    }

    _openCustomPopupMenu(popupMenu) {
        const monitorIndex = Main.layoutManager.findIndexForActor(this);
        
        // Close the menu if it's already open
        if (popupMenu.isOpen) {
            popupMenu.close();
            return Clutter.EVENT_STOP;
        }

        // Store original source actor
        const originalSourceActor = popupMenu.sourceActor;
        
        // Add active style to this button
        this.add_style_pseudo_class('active');

        // Update popup's sourceActor to position correctly
        popupMenu.sourceActor = this;

        // Update positioning for the correct monitor
        if (popupMenu.box) {
            try {
                const monitor = Main.layoutManager.monitors[monitorIndex];
                if (monitor && popupMenu.box._updateFlip) {
                    popupMenu.box._updateFlip(monitor);
                }
            } catch (_e) {}
        }

        // Setup cleanup on menu close
        const openStateId = popupMenu.connect('open-state-changed', (_m, isOpen) => {
            if (isOpen) {
                this.add_style_pseudo_class('active');
            } else {
                this.remove_style_pseudo_class('active');
                popupMenu.sourceActor = originalSourceActor;
                popupMenu.disconnect(openStateId);
            }
        });

        popupMenu.open();
        return Clutter.EVENT_STOP;
    }

    _openMirroredMenu() {
        const monitorIndex = Main.layoutManager.findIndexForActor(this);
        const menu = this._sourceIndicator.menu;

        if (menu.isOpen) {
            menu.close();
            return Clutter.EVENT_STOP;
        }

        // Store original state
        const originalSourceActor = menu.sourceActor;
        const originalBoxPointer = menu.box?._sourceActor;
        const originalSetActive = this._sourceIndicator.setActive?.bind(this._sourceIndicator);
        const originalAddPseudoClass = this._sourceIndicator.add_style_pseudo_class?.bind(this._sourceIndicator);
        
        // Prevent active state on main panel indicator
        this._preventMainPanelActiveState(originalAddPseudoClass);
        
        // Add active style to THIS button
        this.add_style_pseudo_class('active');

        // Update menu's sourceActor
        menu.sourceActor = this;

        // Update BoxPointer positioning
        if (menu.box) {
            this._updateMenuPositioning(menu, monitorIndex);
        }

        // Setup cleanup on menu close
        const openStateId = menu.connect('open-state-changed', (m, isOpen) => {
            if (isOpen) {
                this.add_style_pseudo_class('active');
            } else {
                this._restoreMenuState(menu, originalSourceActor, originalBoxPointer, originalSetActive, originalAddPseudoClass);
                menu.disconnect(openStateId);
            }
        });

        menu.open();
        return Clutter.EVENT_STOP;
    }

    _preventMainPanelActiveState(originalAddPseudoClass) {
        if (this._sourceIndicator.setActive) {
            this._sourceIndicator.setActive = () => {};
        }
        
        if (this._sourceIndicator.add_style_pseudo_class) {
            const originalMethod = this._sourceIndicator.add_style_pseudo_class.bind(this._sourceIndicator);
            this._sourceIndicator.add_style_pseudo_class = (pseudoClass) => {
                if (pseudoClass !== 'active' && pseudoClass !== 'checked') {
                    originalMethod(pseudoClass);
                }
            };
        }

        if (this._sourceIndicator.remove_style_pseudo_class) {
            this._sourceIndicator.remove_style_pseudo_class('active');
            this._sourceIndicator.remove_style_pseudo_class('checked');
        }
    }

    _updateMenuPositioning(menu, monitorIndex) {
        menu.box._sourceActor = this;
        menu.box._sourceAllocation = null;

        const monitor = Main.layoutManager.monitors[monitorIndex];

        // Remove existing constraints
        const constraints = menu.box.get_constraints();
        for (let constraint of constraints) {
            if (constraint.constructor.name === 'BindConstraint' ||
                constraint.constructor.name === 'AlignConstraint') {
                menu.box.remove_constraint(constraint);
            }
        }

        // Override setPosition to keep menu within monitor bounds
        try {
            const oldSetPosition = menu.box.setPosition.bind(menu.box);
            menu.box.setPosition = function(sourceActor, alignment) {
                oldSetPosition(sourceActor, alignment);

                const [x, y] = this.get_position();
                const [w, h] = this.get_size();

                if (x < monitor.x || x + w > monitor.x + monitor.width ||
                    y < monitor.y || y + h > monitor.y + monitor.height) {
                    
                    const [btnX, btnY] = sourceActor.get_transformed_position();
                    const [btnW, btnH] = sourceActor.get_transformed_size();

                    let newX = btnX;
                    let newY = btnY + btnH;

                    if (newX + w > monitor.x + monitor.width) {
                        newX = monitor.x + monitor.width - w;
                    }
                    if (newX < monitor.x) {
                        newX = monitor.x;
                    }
                    if (newY + h > monitor.y + monitor.height) {
                        newY = btnY - h;
                    }

                    this.set_position(newX, newY);
                }
            };
        } catch (e) {
            console.error('[Multi Monitors Add-On] Failed to override setPosition:', String(e));
        }
    }

    _restoreMenuState(menu, originalSourceActor, originalBoxPointer, originalSetActive, originalAddPseudoClass) {
        menu.sourceActor = originalSourceActor;
        if (menu.box) {
            menu.box._sourceActor = originalBoxPointer;
        }
        
        if (originalSetActive) {
            this._sourceIndicator.setActive = originalSetActive;
        }
        if (originalAddPseudoClass) {
            this._sourceIndicator.add_style_pseudo_class = originalAddPseudoClass;
        }
        
        if (this._sourceIndicator && this._sourceIndicator.remove_style_pseudo_class) {
            this._sourceIndicator.remove_style_pseudo_class('active');
            this._sourceIndicator.remove_style_pseudo_class('checked');
        }
        if (this.remove_style_pseudo_class) {
            this.remove_style_pseudo_class('active');
            this.remove_style_pseudo_class('checked');
        }
    }

    destroy() {
        if (this._clockUpdateId) {
            GLib.source_remove(this._clockUpdateId);
            this._clockUpdateId = null;
        }

        if (this._forwardClickTimeoutId) {
            GLib.source_remove(this._forwardClickTimeoutId);
            this._forwardClickTimeoutId = null;
        }

        // Clean up appindicator overlay
        if (this._positionUpdateId) {
            this.disconnect(this._positionUpdateId);
            this._positionUpdateId = null;
        }
        if (this._appIndicatorOverlay) {
            global.stage.remove_child(this._appIndicatorOverlay);
            this._appIndicatorOverlay.destroy();
            this._appIndicatorOverlay = null;
        }

        if (this._role === 'activities') {
            if (this._showingId) {
                Main.overview.disconnect(this._showingId);
                this._showingId = null;
            }
            if (this._hidingId) {
                Main.overview.disconnect(this._hidingId);
                this._hidingId = null;
            }
            if (this._activeWsChangedId) {
                this._workspaceManager.disconnect(this._activeWsChangedId);
                this._activeWsChangedId = null;
            }
            if (this._nWorkspacesChangedId) {
                this._workspaceManager.disconnect(this._nWorkspacesChangedId);
                this._nWorkspacesChangedId = null;
            }
        }
        super.destroy();
    }
});
