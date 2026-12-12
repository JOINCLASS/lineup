/** エージェント状態（server・mcp・web で共有） */
export const AGENT_STATUSES = ['running', 'idle', 'needs-attention', 'exited'] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

/** 状態に付随する任意の理由。needs-attention のときだけ設定する（固定の日本語文言） */
export interface AgentStatusDetail {
  status: AgentStatus;
  attentionReason?: string;
}
