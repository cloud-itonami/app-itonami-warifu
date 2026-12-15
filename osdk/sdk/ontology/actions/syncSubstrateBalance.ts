import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace syncSubstrateBalance {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
    active: {
      displayName: 'Active';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    balanceUsdc: {
      displayName: 'BalanceUsdc';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    chainId: {
      displayName: 'ChainId';
      multiplicity: false;
      nullable: false;
      type: 'integer';
    };
    contractAddress: {
      displayName: 'ContractAddress';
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
    governanceStatus: {
      displayName: 'GovernanceStatus';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    lastSyncedAt: {
      displayName: 'LastSyncedAt';
      multiplicity: false;
      nullable: true;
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
   * Updates the USDC substrate balance from the on-chain state.
   */
  export interface Params {
    readonly active?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly balanceUsdc: ActionParam.PrimitiveType<'double'>;

    readonly chainId: ActionParam.PrimitiveType<'integer'>;

    readonly contractAddress: ActionParam.PrimitiveType<'string'>;

    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly lastSyncedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Updates the USDC substrate balance from the on-chain state.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: syncSubstrateBalance.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<syncSubstrateBalance.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Updates the USDC substrate balance from the on-chain state.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"boolean">} [active]
 * @param {ActionParam.PrimitiveType<"double">} balanceUsdc
 * @param {ActionParam.PrimitiveType<"integer">} chainId
 * @param {ActionParam.PrimitiveType<"string">} contractAddress
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"timestamp">} [lastSyncedAt]
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface syncSubstrateBalance extends ActionDefinition<syncSubstrateBalance.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'syncSubstrateBalance';
    description: 'Updates the USDC substrate balance from the on-chain state.';
    displayName: 'Sync Substrate Balance';
    modifiedEntities: {
      UsdcSubstrate: {
        created: true;
        modified: false;
      };
    };
    parameters: syncSubstrateBalance.ParamsDefinition;
    rid: 'ri.action.sync-substrate-balance';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'sync-substrate-balance';

    signatures: syncSubstrateBalance.Signatures;
  };
  apiName: 'syncSubstrateBalance';
  type: 'action';
  unsanitizedApiName: 'sync-substrate-balance';
  osdkMetadata: typeof $osdkMetadata;
}

export const syncSubstrateBalance: syncSubstrateBalance = {
  apiName: 'syncSubstrateBalance',
  type: 'action',
  unsanitizedApiName: 'sync-substrate-balance',
  osdkMetadata: $osdkMetadata,
};
