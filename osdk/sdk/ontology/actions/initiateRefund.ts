import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace initiateRefund {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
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
    originalAuthorizationId: {
      displayName: 'OriginalAuthorizationId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    processed: {
      displayName: 'Processed';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    reasonCode: {
      displayName: 'ReasonCode';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    refundAmountUsdc: {
      displayName: 'RefundAmountUsdc';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    requestedAt: {
      displayName: 'RequestedAt';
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
   * Creates a refund request against an existing authorization or settlement.
   */
  export interface Params {
    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly originalAuthorizationId: ActionParam.PrimitiveType<'string'>;

    readonly processed?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly reasonCode?: ActionParam.PrimitiveType<'string'> | null;

    readonly refundAmountUsdc: ActionParam.PrimitiveType<'double'>;

    readonly requestedAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Creates a refund request against an existing authorization or settlement.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: initiateRefund.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<initiateRefund.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Creates a refund request against an existing authorization or settlement.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"string">} originalAuthorizationId
 * @param {ActionParam.PrimitiveType<"boolean">} [processed]
 * @param {ActionParam.PrimitiveType<"string">} [reasonCode]
 * @param {ActionParam.PrimitiveType<"double">} refundAmountUsdc
 * @param {ActionParam.PrimitiveType<"timestamp">} requestedAt
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface initiateRefund extends ActionDefinition<initiateRefund.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'initiateRefund';
    description: 'Creates a refund request against an existing authorization or settlement.';
    displayName: 'Initiate Refund';
    modifiedEntities: {
      RefundRequest: {
        created: true;
        modified: false;
      };
    };
    parameters: initiateRefund.ParamsDefinition;
    rid: 'ri.action.initiate-refund';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'initiate-refund';

    signatures: initiateRefund.Signatures;
  };
  apiName: 'initiateRefund';
  type: 'action';
  unsanitizedApiName: 'initiate-refund';
  osdkMetadata: typeof $osdkMetadata;
}

export const initiateRefund: initiateRefund = {
  apiName: 'initiateRefund',
  type: 'action',
  unsanitizedApiName: 'initiate-refund',
  osdkMetadata: $osdkMetadata,
};
