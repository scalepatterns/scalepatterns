---
slug: aws-cloud-foundations
number: 360
title: AWS
track: fde-production-cloud
summary: >-
  Core AWS building blocks for Forward Deployed Engineers: VPCs, IAM, ECS/EKS,
  Lambda, RDS, S3, and CloudWatch.
verifiedAt: "2026-12-04"
sources:
  - title: AWS Well-Architected Framework
    org: AWS
    url: https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html
    type: official-doc
    verifiedAt: "2026-12-04"
  - title: Amazon ECS Developer Guide
    org: AWS
    url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html
    type: official-doc
    verifiedAt: "2026-12-04"
prerequisites:
  - docker
  - iam
related:
  - cloud-deployment
  - secrets-management
  - infrastructure-as-code
quiz:
  beginner:
    - question: Which AWS service provides managed relational databases such as PostgreSQL with automated backups and Multi-AZ failover?
      options:
        - Amazon S3
        - Amazon RDS
        - Amazon CloudFront
        - AWS Lambda
      answer: 1
      explanation: >-
        Amazon RDS manages provisioning, patching, automated backups, and
        Multi-AZ high availability for relational engines including PostgreSQL.
    - question: Why should backend containers and databases run in private VPC subnets rather than public subnets?
      options:
        - Private subnets have free egress
        - Private subnets have no direct inbound internet route, reducing exposure to only the Load Balancer
        - Public subnets do not support TCP
        - Private subnets automatically encrypt all S3 buckets
      answer: 1
      explanation: >-
        Placing compute and databases in private subnets behind an Application
        Load Balancer enforces network isolation and shrinks the attack surface.
    - question: How should an ECS task or EC2 instance authenticate to S3 or Bedrock?
      options:
        - Hardcode an IAM user's long-lived access key in the Dockerfile
        - Attach an IAM Task Role / Instance Profile that issues short-lived temporary credentials
        - Store credentials in a public GitHub repo
        - Disable IAM completely
      answer: 1
      explanation: >-
        IAM roles deliver short-lived STS credentials via the metadata endpoint,
        eliminating static keys in code or environment variables.
  intermediate:
    - question: When choosing between AWS Lambda and ECS Fargate for an AI backend, what favors ECS Fargate?
      options:
        - Long-running SSE streams, persistent DB connection pools, and workloads exceeding Lambda's 15-minute execution limit
        - Sub-second bursty webhooks with zero idle traffic
        - Static HTML hosting
        - DNS routing
      answer: 0
      explanation: >-
        ECS Fargate runs long-lived containers without cold-start spikes or
        15-minute caps, making it ideal for streaming FastAPI/agent backends.
    - question: Why should you configure a VPC Gateway Endpoint for S3 when running private-subnet ECS tasks?
      options:
        - It routes S3 traffic privately over the AWS backbone, avoiding NAT Gateway data-processing charges and internet exposure
        - It converts S3 into a relational database
        - It replaces IAM permissions
        - It disables TLS
      answer: 0
      explanation: >-
        Without an S3 Gateway Endpoint, private-subnet S3 traffic traverses a
        NAT Gateway and incurs per-GB data processing fees.
    - question: What is the primary benefit of managing AWS resources with Terraform or CDK instead of clicking in the AWS Console?
      options:
        - Console clicks are faster for one-off demos, whereas IaC provides repeatable, peer-reviewed, drift-free deployments across customer environments
        - Terraform eliminates AWS billing
        - IaC removes the need for IAM
        - AWS forbids console usage in production
      answer: 0
      explanation: >-
        Infrastructure as Code lets FDEs stamp out identical dev, staging, and
        customer-VPC environments reliably.
scenario:
  prompt: >-
    Your FastAPI + RAG service deployed in a private AWS subnet is incurring
    unexpectedly high NAT Gateway bills because workers download large PDF
    batches from S3 every hour, and the RDS database is currently reachable
    from 0.0.0.0/0.
  hints:
    - Look at VPC Endpoints for S3 traffic.
    - Look at RDS subnet placement and Security Group ingress rules.
  answer: >-
    Add a free S3 VPC Gateway Endpoint to route S3 traffic directly without the
    NAT Gateway, move RDS into isolated private subnets with `PubliclyAccessible=false`,
    and restrict the RDS Security Group to accept port 5432 only from the ECS
    service's Security Group.
---

## Beginner

Many enterprise customers run their workloads on **AWS** and expect Forward Deployed Engineers to deploy inside their cloud account or VPC. Knowing the core AWS primitives lets you ship secure, maintainable systems without over-engineering.

### Essential AWS Services for FDEs

- **Networking (VPC)**: Private subnets for app containers and databases; public subnets only for Application Load Balancers (ALB) and NAT Gateways; Security Groups as stateful firewalls.
- **Compute**:
  - **ECS Fargate**: Serverless containers—great default for FastAPI, RAG services, and worker queues.
  - **AWS Lambda**: Event-driven functions for lightweight webhooks or cron triggers.
- **Storage & Data**:
  - **S3**: Durable object storage for raw PDFs, exports, and model artifacts.
  - **RDS (PostgreSQL)**: Managed database with automated backups and Multi-AZ failover.
- **Security & Ops**: **IAM** roles, **Secrets Manager**, and **CloudWatch** logs/alarms.

## Intermediate

### Production Architecture Checklist

```mermaid
flowchart LR
  User[Client] --> ALB[Application Load Balancer]
  ALB --> ECS[ECS Fargate in Private Subnet]
  ECS --> RDS[(RDS PostgreSQL Private)]
  ECS --> S3VPCE[S3 Gateway Endpoint]
  S3VPCE --> S3[(S3 Bucket)]
  ECS --> SM[Secrets Manager]
```

1. **Zero Static Keys**: Use ECS Task Roles for AWS SDK calls (S3, Bedrock, Secrets Manager) and OIDC federation for GitHub Actions CI/CD so no long-lived IAM access keys ever sit in repositories or environment variables.
2. **Least-Privilege Security Groups**: Reference Security Group IDs (e.g., `RDS SG allows 5432 from ECS SG`) rather than broad CIDR blocks, and keep databases in private subnets with `PubliclyAccessible=false`.
3. **Cost Traps to Avoid**: Large S3 or DynamoDB transfers through a NAT Gateway add per-GB data-processing fees—attach free VPC Gateway Endpoints for S3 and DynamoDB, and set CloudWatch log retention policies (e.g., 30–90 days) instead of keeping debug logs forever.
4. **High Availability & Backups**: Enable RDS Multi-AZ for production customer workloads, verify automated snapshot retention, and run at least two ECS tasks across separate Availability Zones behind the Application Load Balancer.
5. **Reproducible Environments**: Provision VPCs, IAM roles, ECS services, and RDS instances with Terraform or AWS CDK so dev, staging, and customer-account deployments stay identical and auditable.

## Worked Example

```hcl
# Minimal Terraform excerpt: least-privilege RDS Security Group
resource "aws_security_group" "rds_sg" {
  name        = "fde-app-rds-sg"
  description = "Allow PostgreSQL only from ECS app tasks"
  vpc_id      = var.vpc_id

  ingress {
    description     = "PostgreSQL from ECS"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.ecs_tasks_sg.id]
  }
}
```
