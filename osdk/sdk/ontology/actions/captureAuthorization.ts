import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace captureAuthorization {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
    amountUsdc: {
      displayName: 'AmountUsdc';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    authorizationTimestamp: {
      displayName: 'AuthorizationTimestamp';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    cardToken: {
      displayName: 'CardToken';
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
    guarded: {
      displayName: 'Guarded';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    merchantId: {
      displayName: 'MerchantId';
      multiplicity: false;
      nullable: true;
      type: 'string';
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
   * Creates a new card authorization record after validating against the guarded substrate.
   */
  export interface Params {
    readonly amountUsdc: ActionParam.PrimitiveType<'double'>;

    readonly authorizationTimestamp: ActionParam.PrimitiveType<'timestamp'>;

    readonly cardToken: ActionParam.PrimitiveType<'string'>;

    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly guarded?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly merchantId?: ActionParam.PrimitiveType<'string'> | null;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Creates a new card authorization record after validating against the guarded substrate.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: captureAuthorization.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<captureAuthorization.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Creates a new card authorization record after validating against the guarded substrate.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"double">} amountUsdc
 * @param {ActionParam.PrimitiveType<"timestamp">} authorizationTimestamp
 * @param {ActionParam.PrimitiveType<"string">} cardToken
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"boolean">} [guarded]
 * @param {ActionParam.PrimitiveType<"string">} [merchantId]
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface captureAuthorization extends ActionDefinition<captureAuthorization.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'captureAuthorization';
    description: 'Creates a new card authorization record after validating against the guarded substrate.';
    displayName: 'Capture Authorization';
    modifiedEntities: {
      CardAuthorization: {
        created: true;
        modified: false;
      };
    };
    parameters: captureAuthorization.ParamsDefinition;
    rid: 'ri.action.capture-authorization';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'capture-authorization';

    signatures: captureAuthorization.Signatures;
  };
  apiName: 'captureAuthorization';
  type: 'action';
  unsanitizedApiName: 'capture-authorization';
  osdkMetadata: typeof $osdkMetadata;
}

export const captureAuthorization: captureAuthorization = {
  apiName: 'captureAuthorization',
  type: 'action',
  unsanitizedApiName: 'capture-authorization',
  osdkMetadata: $osdkMetadata,
};
