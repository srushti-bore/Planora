import type { ConversationRole, ConversationRow, MessageRow } from '@/db/schema';
import { NotFoundError } from '@/lib/errors';
import { conversationRepository } from '@/repositories/conversation.repository';
import {
  deriveConversationTitleFromPrompt,
  type ConversationDetailDto,
  type ConversationDto,
  type ConversationMessageDto,
  type CreateConversationInput,
  type RenameConversationInput,
} from '@/validation/conversation.schema';

function toConversationDto(row: ConversationRow): ConversationDto {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toConversationMessageDto(row: MessageRow): ConversationMessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role,
    parts: Array.isArray(row.parts) ? row.parts : [],
    createdAt: row.createdAt.toISOString(),
  };
}

export const conversationService = {
  async list(userId: string): Promise<ConversationDto[]> {
    const rows = await conversationRepository.listByUser(userId);
    return rows.map(toConversationDto);
  },

  async create(
    userId: string,
    input: CreateConversationInput = {},
    now?: Date,
  ): Promise<ConversationDto> {
    const created = await conversationRepository.create(userId, input.title ?? null, now);
    return toConversationDto(created);
  },

  async getDetail(userId: string, conversationId: string): Promise<ConversationDetailDto> {
    const row = await conversationRepository.findById(userId, conversationId);
    if (!row) {
      throw new NotFoundError('Conversation not found');
    }
    const messageRows = await conversationRepository.listMessages(userId, conversationId);
    return {
      conversation: toConversationDto(row),
      messages: messageRows.map(toConversationMessageDto),
    };
  },

  async rename(
    userId: string,
    conversationId: string,
    input: RenameConversationInput,
    now?: Date,
  ): Promise<ConversationDto> {
    const updated = await conversationRepository.rename(userId, conversationId, input.title, now);
    if (!updated) {
      throw new NotFoundError('Conversation not found');
    }
    return toConversationDto(updated);
  },

  async delete(userId: string, conversationId: string): Promise<void> {
    const deleted = await conversationRepository.deleteById(userId, conversationId);
    if (!deleted) {
      throw new NotFoundError('Conversation not found');
    }
  },

  /**
   * Verifies ownership and returns recent messages bounded to MAX_HISTORY_MESSAGES (FR-CONV-005, FR-CONV-006).
   */
  async loadContextWindow(
    userId: string,
    conversationId: string,
    maxHistoryMessages: number,
  ): Promise<{
    conversation: ConversationDto;
    messages: ConversationMessageDto[];
  }> {
    const detail = await this.getDetail(userId, conversationId);
    const limit =
      Number.isFinite(maxHistoryMessages) && maxHistoryMessages >= 1
        ? Math.floor(maxHistoryMessages)
        : 1;
    const recent =
      detail.messages.length <= limit
        ? detail.messages
        : detail.messages.slice(detail.messages.length - limit);

    return {
      conversation: detail.conversation,
      messages: recent,
    };
  },

  async appendMessage(params: {
    userId: string;
    conversationId: string;
    role: ConversationRole;
    parts: Array<Record<string, unknown>>;
    autoTitleFromPrompt?: string;
    createdAt?: Date;
  }): Promise<{ conversation: ConversationDto; message: ConversationMessageDto }> {
    const autoTitleIfNull = params.autoTitleFromPrompt
      ? deriveConversationTitleFromPrompt(params.autoTitleFromPrompt)
      : null;

    const appended = await conversationRepository.appendMessage({
      userId: params.userId,
      conversationId: params.conversationId,
      role: params.role,
      parts: params.parts,
      autoTitleIfNull,
      createdAt: params.createdAt,
    });

    if (!appended) {
      throw new NotFoundError('Conversation not found');
    }

    return {
      conversation: toConversationDto(appended.conversation),
      message: toConversationMessageDto(appended.message),
    };
  },
};
