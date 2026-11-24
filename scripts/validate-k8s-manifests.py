#!/usr/bin/env python3
"""
Kubernetes Manifest Validator for Hoppy Platform (HOPPY-31, HOPPY-32)
Validates all YAML manifests in infra/k8s against standard Kubernetes schema conventions,
namespace isolation, StatefulSet/Deployment configurations, Service selectors, Ingress, HPA, and probes.
"""

import sys
from pathlib import Path
from typing import Any, Dict, List

import yaml

EXPECTED_NAMESPACE = "hoppy-prod"
K8S_ROOT = Path(__file__).resolve().parent.parent / "infra" / "k8s"


def validate_metadata(doc: Dict[str, Any], file_path: Path) -> List[str]:
    errors = []
    metadata = doc.get("metadata")
    if not isinstance(metadata, dict):
        return [f"Missing or invalid 'metadata' in {file_path}"]

    if not metadata.get("name"):
        errors.append(f"Missing 'metadata.name' in {file_path}")

    kind = doc.get("kind")
    if kind != "Namespace":
        namespace = metadata.get("namespace")
        if namespace != EXPECTED_NAMESPACE:
            errors.append(
                f"Expected namespace '{EXPECTED_NAMESPACE}', found '{namespace}' in {file_path} ({metadata.get('name')})"
            )

    return errors


def validate_statefulset(doc: Dict[str, Any], file_path: Path) -> List[str]:
    errors = []
    spec = doc.get("spec", {})
    name = doc.get("metadata", {}).get("name", "unknown")

    if not spec.get("serviceName"):
        errors.append(f"StatefulSet '{name}' missing 'spec.serviceName' in {file_path}")

    if "replicas" not in spec or spec["replicas"] < 1:
        errors.append(f"StatefulSet '{name}' invalid 'spec.replicas' in {file_path}")

    vcts = spec.get("volumeClaimTemplates", [])
    if not vcts:
        errors.append(
            f"StatefulSet '{name}' requires 'spec.volumeClaimTemplates' for persistence in {file_path}"
        )
    for vct in vcts:
        vct_spec = vct.get("spec", {})
        if not vct_spec.get("accessModes"):
            errors.append(
                f"StatefulSet '{name}' VCT missing 'accessModes' in {file_path}"
            )
        if not vct_spec.get("resources", {}).get("requests", {}).get("storage"):
            errors.append(
                f"StatefulSet '{name}' VCT missing storage request in {file_path}"
            )

    template_spec = spec.get("template", {}).get("spec", {})
    containers = template_spec.get("containers", [])
    if not containers:
        errors.append(
            f"StatefulSet '{name}' has no containers in template in {file_path}"
        )

    for c in containers:
        c_name = c.get("name", "unnamed")
        if not c.get("image"):
            errors.append(
                f"Container '{c_name}' in StatefulSet '{name}' missing image in {file_path}"
            )
        if not c.get("livenessProbe"):
            errors.append(
                f"Container '{c_name}' in StatefulSet '{name}' missing livenessProbe in {file_path}"
            )
        if not c.get("readinessProbe"):
            errors.append(
                f"Container '{c_name}' in StatefulSet '{name}' missing readinessProbe in {file_path}"
            )
        resources = c.get("resources", {})
        if not resources.get("requests") or not resources.get("limits"):
            errors.append(
                f"Container '{c_name}' in StatefulSet '{name}' missing resource requests/limits in {file_path}"
            )

    return errors


def validate_service(doc: Dict[str, Any], file_path: Path) -> List[str]:
    errors = []
    spec = doc.get("spec", {})
    name = doc.get("metadata", {}).get("name", "unknown")

    ports = spec.get("ports", [])
    if not ports:
        errors.append(f"Service '{name}' has no ports in {file_path}")

    for p in ports:
        if not p.get("port"):
            errors.append(f"Service '{name}' port missing port number in {file_path}")

    if not spec.get("selector") and spec.get("type") != "ExternalName":
        errors.append(f"Service '{name}' missing selector in {file_path}")

    return errors


def validate_deployment(doc: Dict[str, Any], file_path: Path) -> List[str]:
    errors = []
    spec = doc.get("spec", {})
    name = doc.get("metadata", {}).get("name", "unknown")

    if "replicas" not in spec or spec["replicas"] < 1:
        errors.append(f"Deployment '{name}' invalid 'spec.replicas' in {file_path}")

    strategy = spec.get("strategy", {})
    rolling_update = strategy.get("rollingUpdate", {})
    if rolling_update.get("maxUnavailable") != 0:
        errors.append(
            f"Deployment '{name}' requires 'maxUnavailable: 0' for zero-downtime rolling updates in {file_path}"
        )

    template_spec = spec.get("template", {}).get("spec", {})
    containers = template_spec.get("containers", [])
    if not containers:
        errors.append(f"Deployment '{name}' has no containers in template in {file_path}")

    for c in containers:
        c_name = c.get("name", "unnamed")
        if not c.get("image"):
            errors.append(f"Container '{c_name}' in Deployment '{name}' missing image in {file_path}")
        if not c.get("livenessProbe"):
            errors.append(f"Container '{c_name}' in Deployment '{name}' missing livenessProbe in {file_path}")
        if not c.get("readinessProbe"):
            errors.append(f"Container '{c_name}' in Deployment '{name}' missing readinessProbe in {file_path}")
        resources = c.get("resources", {})
        if not resources.get("requests") or not resources.get("limits"):
            errors.append(
                f"Container '{c_name}' in Deployment '{name}' missing resource requests/limits in {file_path}"
            )

    return errors


def validate_ingress(doc: Dict[str, Any], file_path: Path) -> List[str]:
    errors = []
    name = doc.get("metadata", {}).get("name", "unknown")
    spec = doc.get("spec", {})

    rules = spec.get("rules", [])
    if not rules:
        errors.append(f"Ingress '{name}' missing rules in {file_path}")

    tls = spec.get("tls", [])
    if not tls:
        errors.append(f"Ingress '{name}' missing TLS configuration in {file_path}")

    annotations = doc.get("metadata", {}).get("annotations", {})
    if "cert-manager.io/cluster-issuer" not in annotations:
        errors.append(f"Ingress '{name}' missing cert-manager cluster-issuer annotation in {file_path}")
    if "nginx.ingress.kubernetes.io/proxy-body-size" not in annotations:
        errors.append(f"Ingress '{name}' missing proxy-body-size annotation in {file_path}")

    return errors


def validate_hpa(doc: Dict[str, Any], file_path: Path) -> List[str]:
    errors = []
    name = doc.get("metadata", {}).get("name", "unknown")
    spec = doc.get("spec", {})

    target_ref = spec.get("scaleTargetRef", {})
    if not target_ref.get("name") or not target_ref.get("kind"):
        errors.append(f"HPA '{name}' missing valid scaleTargetRef in {file_path}")

    min_replicas = spec.get("minReplicas", 0)
    max_replicas = spec.get("maxReplicas", 0)
    if min_replicas < 1 or max_replicas <= min_replicas:
        errors.append(f"HPA '{name}' invalid minReplicas ({min_replicas}) or maxReplicas ({max_replicas}) in {file_path}")

    metrics = spec.get("metrics", [])
    if not metrics:
        errors.append(f"HPA '{name}' missing metrics in {file_path}")

    return errors


def validate_file(file_path: Path) -> (int, List[str]):
    errors = []
    doc_count = 0
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            docs = list(yaml.safe_load_all(f))
    except Exception as e:
        return 0, [f"YAML parsing error in {file_path}: {e}"]

    for doc in docs:
        if not doc:
            continue
        doc_count += 1
        api_version = doc.get("apiVersion")
        kind = doc.get("kind")
        if not api_version or not kind:
            errors.append(f"Missing apiVersion or kind in {file_path}")
            continue

        errors.extend(validate_metadata(doc, file_path))

        if kind == "StatefulSet":
            errors.extend(validate_statefulset(doc, file_path))
        elif kind == "Deployment":
            errors.extend(validate_deployment(doc, file_path))
        elif kind == "Service":
            errors.extend(validate_service(doc, file_path))
        elif kind == "Ingress":
            errors.extend(validate_ingress(doc, file_path))
        elif kind == "HorizontalPodAutoscaler":
            errors.extend(validate_hpa(doc, file_path))
        elif kind == "ConfigMap":
            if not doc.get("data"):
                errors.append(
                    f"ConfigMap '{doc.get('metadata', {}).get('name')}' has no data in {file_path}"
                )
        elif kind == "Secret":
            if not doc.get("data") and not doc.get("stringData"):
                errors.append(
                    f"Secret '{doc.get('metadata', {}).get('name')}' has no data/stringData in {file_path}"
                )

    return doc_count, errors


def main() -> int:
    if not K8S_ROOT.exists():
        print(f"Error: Directory {K8S_ROOT} not found.")
        return 1

    yaml_files = sorted(list(K8S_ROOT.rglob("*.yaml")) + list(K8S_ROOT.rglob("*.template")))
    if not yaml_files:
        print(f"Error: No Kubernetes manifests found in {K8S_ROOT}")
        return 1

    print("=" * 70)
    print("Hoppy Kubernetes Manifest Validator (HOPPY-31, HOPPY-32)")
    print(f"Scanning manifests in: {K8S_ROOT}")
    print("=" * 70)

    total_docs = 0
    total_errors = []

    for yf in yaml_files:
        rel_path = yf.relative_to(K8S_ROOT)
        count, file_errors = validate_file(yf)
        total_docs += count
        status = "OK" if not file_errors else "FAILED"
        print(f"  [{status}] {rel_path} ({count} documents)")
        if file_errors:
            for err in file_errors:
                print(f"       ERROR: {err}")
            total_errors.extend(file_errors)

    print("-" * 70)
    print(f"Total manifest files validated: {len(yaml_files)}")
    print(f"Total Kubernetes resources:     {total_docs}")

    if total_errors:
        print(f"FAILED: Found {len(total_errors)} validation errors.")
        return 1

    print("SUCCESS: All Kubernetes manifests conform to specification.")
    print("=" * 70)
    return 0


if __name__ == "__main__":
    sys.exit(main())
