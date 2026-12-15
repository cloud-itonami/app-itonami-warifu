import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace settleTransaction {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
    authorizationId: {
      displayName: 'AuthorizationId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    createdAt: {
      displayName: 'CreatedAt';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    egressPermitted: {
      displayName: 'EgressPermitted';
      multiplicity: false;
      nullable: false;
      type: 'boolean';
    };
    entityId: {
      displayName: 'EntityId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    executionMode: {
      displayName: 'ExecutionMode';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    feeWaived: {
      displayName: 'FeeWaived';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    governanceStatus: {
      displayName: 'GovernanceStatus';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    onChainTxHash: {
      displayName: 'OnChainTxHash';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    settledAmountUsdc: {
      displayName: 'SettledAmountUsdc';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    settlementTimestamp: {
      displayName: 'SettlementTimestamp';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    updatedAt: {
      displayName: 'UpdatedAt';
      multiplicity: false;
      nullable: true;
      type: 'timestamp';
    };
    validationDigest: {
      displayName: 'ValidationDigest';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
  };

  /**
   * Finalizes a previously authorized transaction by creating a settlement record on the USDC substrate.
   */
  export interface Params {
    readonly authorizationId: ActionParam.PrimitiveType<'string'>;

    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly feeWaived?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly onChainTxHash?: ActionParam.PrimitiveType<'string'> | null;

    readonly settledAmountUsdc: ActionParam.PrimitiveType<'double'>;

    readonly settlementTimestamp: ActionParam.PrimitiveType<'timestamp'>;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Finalizes a previously authorized transaction by creating a settlement record on the USDC substrate.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: settleTransaction.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<settleTransaction.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Finalizes a previously authorized transaction by creating a settlement record on the USDC substrate.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"string">} authorizationId
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"boolean">} [feeWaived]
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"string">} [onChainTxHash]
 * @param {ActionParam.PrimitiveType<"double">} settledAmountUsdc
 * @param {ActionParam.PrimitiveType<"timestamp">} settlementTimestamp
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface settleTransaction extends ActionDefinition<settleTransaction.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'settleTransaction';
    description: 'Finalizes a previously authorized transaction by creating a settlement record on the USDC substrate.';
    displayName: 'Settle Transaction';
    modifiedEntities: {
      SettlementRecord: {
        created: true;
        modified: false;
      };
    };
    parameters: settleTransaction.ParamsDefinition;
    rid: 'ri.action.settle-transaction';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'settle-transaction';

    signatures: settleTransaction.Signatures;
  };
  apiName: 'settleTransaction';
  type: 'action';
  unsanitizedApiName: 'settle-transaction';
  osdkMetadata: typeof $osdkMetadata;
}

export const settleTransaction: settleTransaction = {
  apiName: 'settleTransaction',
  type: 'action',
  unsanitizedApiName: 'settle-transaction',
  osdkMetadata: $osdkMetadata,
};
