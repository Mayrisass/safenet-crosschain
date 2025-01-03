#!/bin/bash

owner=$1
repo=$2
project=$3
issue=$4

echo "Owner: "$owner
echo "Repo: "$repo
echo "Project: "$project
echo "Issue: "$issue

issue_body=$(gh issue view --repo $owner'/'$repo $issue --json body --jq .body)
component=$(echo "$issue_body" | sed -n '/### Component/{n;n;p;}')

echo "Component: "$component


echo "--------------------------"

echo "Load Item and Project ID"
item_and_project_id=$(gh api graphql -f query='
query($owner: String!, $repo: String!, $issue: Int!) {
    repository(owner: $owner, name: $repo) {
        issue(number: $issue) {
            projectItems(first: 5) {
                nodes {
                    id
                    project {
                        id
                        number
                    }
                }
            }
        }
    }
}' --field owner="$owner" --field repo="$repo" --field issue=$issue --jq '.data.repository.issue.projectItems.nodes.[] | select(.project.number=='$project') | "\(.id) \(.project.id)"')
read item_id project_id <<< "$item_and_project_id"

echo "Load Field ID"
field_id=$(gh project field-list $project --owner $owner --format json -q '.fields.[] | select(.name | contains("Component")) | .id')

echo "Load Option ID"
option_id=$(gh project field-list $project --owner $owner --format json -q '.fields.[] | select(.name=="Component") | .options.[] | select(.name=="'$component'") | .id')

echo "--------------------------"

echo "Project ID: "$project_id
echo "Item ID: "$item_id
echo "Field ID: "$field_id
echo "Option ID: "$option_id

echo "--------------------------"

echo "Assing Component"
gh project item-edit --project-id $project_id --id $item_id --field-id $field_id --single-select-option-id $option_id
