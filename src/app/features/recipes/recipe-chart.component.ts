import { Component, computed, input } from '@angular/core';
import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { MATERIALS } from '@sim/content/materials';
import type { Availability, RecipeGraph, SourceYieldShare } from '@sim/content/recipe-graph';
import { layoutRecipeGraph, NODE_HEIGHT, NODE_WIDTH } from '@sim/content/recipe-layout';
import type { LayoutLink, LayoutNode, Point } from '@sim/content/recipe-layout';

interface Palette {
  stroke: string;
  fill: string;
  text: string;
  muted: string;
  dash: string | null;
  glyph: string | null;
}

const BLOCKED_PALETTE: Record<Exclude<Availability, 'available'>, Palette> = {
  locked: {
    stroke: '#64748b',
    fill: '#1e293b',
    text: '#94a3b8',
    muted: '#64748b',
    dash: '5 4',
    glyph: '🔒',
  },
  planned: {
    stroke: '#334155',
    fill: '#0f172a',
    text: '#64748b',
    muted: '#475569',
    dash: '2 5',
    glyph: '⋯',
  },
};

const LINK_STROKE: Record<Availability, string> = {
  available: '#38bdf8',
  locked: '#475569',
  planned: '#1e293b',
};

const STATUS_LABEL: Record<Availability, string> = {
  available: 'Available',
  locked: 'Locked',
  planned: 'Not in the game yet',
};

const TERRAIN_PALETTE: Palette = {
  stroke: '#f59e0b',
  fill: '#292524',
  text: '#fef3c7',
  muted: '#fbbf24',
  dash: null,
  glyph: null,
};

const OPERATOR_PALETTE: Palette = {
  stroke: '#38bdf8',
  fill: '#082f49',
  text: '#e0f2fe',
  muted: '#7dd3fc',
  dash: null,
  glyph: null,
};

const MATERIAL_PALETTE: Palette = {
  stroke: '#f1f5f9',
  fill: '#1e293b',
  text: '#f1f5f9',
  muted: '#f1f5f9',
  dash: null,
  glyph: null,
};

const CORNER_RADIUS: Record<LayoutNode['kind'], number> = { source: 4, material: 8, recipe: 26 };

function status(entry: { availability: Availability; reason?: string }): string {
  return entry.reason
    ? `${STATUS_LABEL[entry.availability]} — ${entry.reason}`
    : STATUS_LABEL[entry.availability];
}

/** A single-material source states no odds — "Sand 100%" reads as a warning rather than a fact. */
function yieldSummary(yields: readonly SourceYieldShare[]): string {
  return yields
    .map(({ material, share }) =>
      yields.length === 1
        ? MATERIALS[material].label
        : `${MATERIALS[material].label} ${Math.round(share * 100)}%`,
    )
    .join(' · ');
}

const PADDING = 28;

/**
 * The whole tech tree as one SVG. The drawing is a single `role="img"` because a screen reader
 * walking hundreds of loose shapes learns nothing; the table beneath it carries the same content in
 * a form assistive tech can actually navigate.
 */
@Component({
  selector: 'app-recipe-chart',
  template: `
    <div class="overflow-x-auto">
      <svg
        role="img"
        [attr.aria-label]="summary()"
        [attr.viewBox]="viewBox()"
        [attr.width]="layout().width + PADDING * 2"
        class="h-auto max-w-none"
      >
        @for (link of layout().links; track $index) {
          <path
            data-link
            [attr.d]="linkPath(link)"
            [attr.stroke]="linkStroke(link)"
            [attr.stroke-dasharray]="link.availability === 'available' ? null : '5 4'"
            stroke-width="2"
            fill="none"
          />
        }
        @for (node of layout().nodes; track node.key) {
          <g [attr.data-node]="node.key" [attr.data-availability]="node.availability">
            @if (node.reason) {
              <title>{{ node.label }} — {{ node.reason }}</title>
            }
            <rect
              [attr.x]="node.x"
              [attr.y]="node.y"
              [attr.width]="NODE_WIDTH"
              [attr.height]="NODE_HEIGHT"
              [attr.rx]="CORNER_RADIUS[node.kind]"
              [attr.fill]="palette(node).fill"
              [attr.stroke]="palette(node).stroke"
              [attr.stroke-dasharray]="palette(node).dash"
              stroke-width="2"
            />
            <text
              [attr.x]="node.x + 12"
              [attr.y]="node.y + 21"
              [attr.fill]="palette(node).text"
              font-size="13"
              font-weight="600"
            >
              {{ node.label }}
            </text>
            <text
              [attr.x]="node.x + 12"
              [attr.y]="node.y + 37"
              [attr.fill]="palette(node).muted"
              font-size="11"
            >
              {{ subtitle(node) }}
            </text>
            @if (palette(node).glyph; as glyph) {
              <text
                data-testid="state-glyph"
                aria-hidden="true"
                [attr.x]="node.x + NODE_WIDTH - 12"
                [attr.y]="node.y + 20"
                [attr.fill]="palette(node).muted"
                text-anchor="end"
                font-size="12"
              >
                {{ glyph }}
              </text>
            }
          </g>
        }
      </svg>
    </div>

    <table data-testid="source-table" class="sr-only">
      <caption>
        Every source, what it yields and whether it is reachable yet
      </caption>
      <thead>
        <tr>
          <th scope="col">Source</th>
          <th scope="col">Yields</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        @for (row of sourceRows(); track row.id) {
          <tr data-testid="source-row">
            <th scope="row">{{ row.label }}</th>
            <td>{{ row.yields }}</td>
            <td>{{ row.status }}</td>
          </tr>
        }
      </tbody>
    </table>

    <table data-testid="recipe-table" class="sr-only">
      <caption>
        Every recipe, its inputs and whether it is reachable yet
      </caption>
      <thead>
        <tr>
          <th scope="col">Output</th>
          <th scope="col">Inputs</th>
          <th scope="col">Operator</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.id) {
          <tr>
            <th scope="row">{{ row.output }}</th>
            <td>{{ row.inputs }}</td>
            <td>{{ row.operator }}</td>
            <td>{{ row.status }}</td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class RecipeChartComponent {
  readonly graph = input.required<RecipeGraph>();

  protected readonly NODE_WIDTH = NODE_WIDTH;
  protected readonly NODE_HEIGHT = NODE_HEIGHT;
  protected readonly PADDING = PADDING;
  protected readonly CORNER_RADIUS = CORNER_RADIUS;

  protected readonly layout = computed(() => layoutRecipeGraph(this.graph()));

  protected readonly viewBox = computed(() => {
    const { width, height } = this.layout();
    return `${-PADDING} ${-PADDING} ${width + PADDING * 2} ${height + PADDING * 2}`;
  });

  protected readonly summary = computed(() => {
    const nodes = this.graph().nodes;
    const reachable = nodes.filter((node) => node.availability === 'available').length;
    return `Materials diagram: ${reachable} of ${nodes.length} materials reachable so far. The tables below list every source and every recipe.`;
  });

  protected readonly sourceRows = computed(() =>
    this.graph().sources.map((source) => ({
      id: source.id,
      label: source.label,
      yields: yieldSummary(source.yields),
      status: status(source),
    })),
  );

  protected readonly rows = computed(() =>
    this.graph().edges.map((edge) => ({
      id: edge.id,
      output: MATERIALS[edge.output].label,
      inputs: edge.inputs.map((input) => MATERIALS[input].label).join(' and '),
      operator: edge.operator ? MACHINE_DEFS[edge.operator].label : 'None yet',
      status: status(edge),
    })),
  );

  protected palette(node: LayoutNode): Palette {
    if (node.availability !== 'available') return BLOCKED_PALETTE[node.availability];
    switch (node.kind) {
      case 'source':
        return TERRAIN_PALETTE;
      case 'recipe':
        return OPERATOR_PALETTE;
      case 'material':
        return { ...MATERIAL_PALETTE, stroke: node.colorHex, muted: node.colorHex };
    }
  }

  protected subtitle(node: LayoutNode): string {
    switch (node.kind) {
      case 'source':
        return yieldSummary(node.yields);
      case 'recipe':
        return node.operator
          ? `${MACHINE_DEFS[node.operator].label} · Ƶ${node.cost}`
          : 'no operator yet';
      case 'material':
        return `sells for Ƶ${node.sellPrice}`;
    }
  }

  protected linkStroke(link: LayoutLink): string {
    return LINK_STROKE[link.availability];
  }

  /** A cubic through the layout's elbow points: same routing, without the hard corners. */
  protected linkPath(link: LayoutLink): string {
    const [start, controlA, controlB, end] = link.points as readonly Point[];
    return `M ${start.x} ${start.y} C ${controlA.x} ${controlA.y}, ${controlB.x} ${controlB.y}, ${end.x} ${end.y}`;
  }
}
