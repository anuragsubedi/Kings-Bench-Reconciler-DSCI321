"""
Network Analysis for King's Bench Plea Rolls (KB 27/799)

This script extracts individuals and builds network statistics from the AI HTR output.
It generates aggregated data for visualization in the webapp.

Data Source: AI_HTR_Output.json (has structured firstName/lastName)
Output: 
  - datasets/network_stats.json (JSON statistics)
  - webapp/static/litigation_network.png (Graphviz visualization)
"""

import json
import os
from collections import defaultdict
from versatile_digraph import VersatileDigraph


def extract_full_name(person):
    """
    Extract full name from a person object.
    Returns "FirstName LastName" or just available parts.
    """
    first = person.get('firstName', '').strip()
    last = person.get('lastName', '').strip()
    
    if first and last:
        return f"{first} {last}"
    elif last:
        return last
    elif first:
        return first
    return None


def extract_person_details(person):
    """
    Extract additional details from a person object.
    Returns dict with location, descriptions, occupations.
    """
    details = {
        'location': person.get('location', ''),
        'descriptions': [],
        'occupations': []
    }
    
    # Get description (single string)
    if person.get('description'):
        details['descriptions'].append(person['description'])
    
    # Get occupations (list)
    if person.get('occupations'):
        details['occupations'].extend(person['occupations'])
    
    # Get relationship description if present
    if person.get('relationship_description'):
        details['descriptions'].append(person['relationship_description'])
    
    return details


def analyze_network(ai_data):
    """
    Main analysis function. Extracts statistics from AI HTR data.
    
    Returns:
    - individuals: dict of person stats (keyed by full_name)
    - counties: dict of county stats (keyed by county name)
    - top_plaintiffs: list of (name, count) tuples
    - top_defendants: list of (name, count) tuples
    - litigation_edges: list of (plaintiff, defendant, case_count) for network graph
    """
    
    # Data structures for aggregation
    individuals = defaultdict(lambda: {
        'full_name': '',
        'plaintiff_count': 0,
        'defendant_count': 0,
        'total_cases': 0,
        'counties': set(),
        'locations': set(),
        'descriptions': set(),
        'occupations': set(),
        'cases_as_plaintiff': [],
        'cases_as_defendant': []
    })
    
    counties = defaultdict(lambda: {
        'county': '',
        'case_count': 0,
        'plaintiffs': set(),
        'defendants': set(),
        'plea_types': defaultdict(int)
    })
    
    # Edge tracking for litigation network (plaintiff -> defendant)
    litigation_edges = defaultdict(int)
    
    # Process each case
    cases = ai_data.get('cases', [])
    
    for case_idx, case in enumerate(cases):
        county = case.get('county', 'Unknown')
        source_image = case.get('source_image_directory', '')
        is_crown = case.get('isCrownPlaintiff', False)
        
        # Get plea type
        plea_obj = case.get('plea', {})
        if isinstance(plea_obj, dict):
            plea_type = plea_obj.get('primary_charge', 'unknown')
        else:
            plea_type = str(plea_obj) if plea_obj else 'unknown'
        
        # Update county stats
        counties[county]['county'] = county
        counties[county]['case_count'] += 1
        counties[county]['plea_types'][plea_type] += 1
        
        # Extract plaintiffs
        plaintiff_names = []
        plaintiffs = case.get('plaintiffs', [])
        
        # Handle Crown as plaintiff
        if is_crown:
            plaintiff_names.append('Rex (The Crown)')
            individuals['Rex (The Crown)']['full_name'] = 'Rex (The Crown)'
            individuals['Rex (The Crown)']['plaintiff_count'] += 1
            individuals['Rex (The Crown)']['total_cases'] += 1
            individuals['Rex (The Crown)']['counties'].add(county)
            individuals['Rex (The Crown)']['cases_as_plaintiff'].append(case_idx)
            counties[county]['plaintiffs'].add('Rex (The Crown)')
        
        # Process individual plaintiffs
        for p in plaintiffs:
            name = extract_full_name(p)
            if name:
                plaintiff_names.append(name)
                details = extract_person_details(p)
                
                individuals[name]['full_name'] = name
                individuals[name]['plaintiff_count'] += 1
                individuals[name]['total_cases'] += 1
                individuals[name]['counties'].add(county)
                individuals[name]['cases_as_plaintiff'].append(case_idx)
                
                if details['location']:
                    individuals[name]['locations'].add(details['location'])
                for desc in details['descriptions']:
                    individuals[name]['descriptions'].add(desc)
                for occ in details['occupations']:
                    individuals[name]['occupations'].add(occ)
                
                counties[county]['plaintiffs'].add(name)
        
        # Extract defendants
        defendant_names = []
        defendants = case.get('defendants', [])
        
        for d in defendants:
            name = extract_full_name(d)
            if name:
                defendant_names.append(name)
                details = extract_person_details(d)
                
                individuals[name]['full_name'] = name
                individuals[name]['defendant_count'] += 1
                individuals[name]['total_cases'] += 1
                individuals[name]['counties'].add(county)
                individuals[name]['cases_as_defendant'].append(case_idx)
                
                if details['location']:
                    individuals[name]['locations'].add(details['location'])
                for desc in details['descriptions']:
                    individuals[name]['descriptions'].add(desc)
                for occ in details['occupations']:
                    individuals[name]['occupations'].add(occ)
                
                counties[county]['defendants'].add(name)
        
        # Create litigation edges (plaintiff -> defendant)
        for p_name in plaintiff_names:
            for d_name in defendant_names:
                if p_name != d_name:  # Avoid self-loops
                    edge_key = (p_name, d_name)
                    litigation_edges[edge_key] += 1
    
    return individuals, counties, litigation_edges


def generate_stats_json(individuals, counties, litigation_edges):
    """
    Convert analysis results to JSON-serializable format.
    """
    
    # Convert individuals (sets to lists for JSON)
    individuals_list = []
    for name, stats in individuals.items():
        individuals_list.append({
            'full_name': stats['full_name'],
            'plaintiff_count': stats['plaintiff_count'],
            'defendant_count': stats['defendant_count'],
            'total_cases': stats['total_cases'],
            'counties': list(stats['counties']),
            'locations': list(stats['locations']),
            'descriptions': list(stats['descriptions']),
            'occupations': list(stats['occupations'])
        })
    
    # Sort by total cases (descending)
    individuals_list.sort(key=lambda x: x['total_cases'], reverse=True)
    
    # Convert counties (sets to lists for JSON)
    counties_list = []
    for county_name, stats in counties.items():
        counties_list.append({
            'county': stats['county'],
            'case_count': stats['case_count'],
            'unique_plaintiffs': len(stats['plaintiffs']),
            'unique_defendants': len(stats['defendants']),
            'plaintiff_names': list(stats['plaintiffs']),
            'defendant_names': list(stats['defendants']),
            'plea_types': dict(stats['plea_types'])
        })
    
    # Sort counties by case count (descending)
    counties_list.sort(key=lambda x: x['case_count'], reverse=True)
    
    # Convert litigation edges to list
    edges_list = []
    for (plaintiff, defendant), count in litigation_edges.items():
        edges_list.append({
            'plaintiff': plaintiff,
            'defendant': defendant,
            'case_count': count
        })
    
    # Sort edges by case count (descending)
    edges_list.sort(key=lambda x: x['case_count'], reverse=True)
    
    # Create top lists
    top_plaintiffs = [
        {'name': p['full_name'], 'count': p['plaintiff_count']}
        for p in sorted(individuals_list, key=lambda x: x['plaintiff_count'], reverse=True)[:20]
        if p['plaintiff_count'] > 0
    ]
    
    top_defendants = [
        {'name': d['full_name'], 'count': d['defendant_count']}
        for d in sorted(individuals_list, key=lambda x: x['defendant_count'], reverse=True)[:20]
        if d['defendant_count'] > 0
    ]
    
    top_litigants = [
        {'name': l['full_name'], 'total_cases': l['total_cases'], 
         'as_plaintiff': l['plaintiff_count'], 'as_defendant': l['defendant_count']}
        for l in individuals_list[:20]
    ]
    
    # Summary statistics
    summary = {
        'total_individuals': len(individuals_list),
        'total_counties': len(counties_list),
        'total_cases': sum(c['case_count'] for c in counties_list),
        'total_litigation_edges': len(edges_list),
        'crown_cases': next((p['plaintiff_count'] for p in individuals_list if p['full_name'] == 'Rex (The Crown)'), 0)
    }
    
    return {
        'summary': summary,
        'individuals': individuals_list,
        'counties': counties_list,
        'litigation_edges': edges_list[:100],  # Top 100 edges for performance
        'top_plaintiffs': top_plaintiffs,
        'top_defendants': top_defendants,
        'top_litigants': top_litigants
    }


def build_litigation_digraph(litigation_edges, individuals, top_n=30, exclude_crown=True):
    """
    Build a VersatileDigraph representing the litigation network.
    
    Args:
        litigation_edges: dict of (plaintiff, defendant) -> case_count
        individuals: dict of name -> individual stats
        top_n: Number of top edges to include (for visualization clarity)
        exclude_crown: Whether to exclude Crown (Rex) from the graph
    
    Returns:
        VersatileDigraph instance with litigation network
    """
    graph = VersatileDigraph()
    
    # Sort edges by case count and take top N
    sorted_edges = sorted(litigation_edges.items(), key=lambda x: x[1], reverse=True)
    
    # Filter and limit edges
    edge_count = 0
    for (plaintiff, defendant), case_count in sorted_edges:
        # Skip Crown if requested
        if exclude_crown and (plaintiff == 'Rex (The Crown)' or defendant == 'Rex (The Crown)'):
            continue
        
        # Get node values (total cases for each individual)
        plaintiff_cases = individuals.get(plaintiff, {}).get('total_cases', 1)
        defendant_cases = individuals.get(defendant, {}).get('total_cases', 1)
        
        # Add edge (this also adds nodes if they don't exist)
        graph.add_edge(
            start_node_id=plaintiff,
            end_node_id=defendant,
            start_node_value=plaintiff_cases,
            end_node_value=defendant_cases,
            edge_name=f"sues",
            edge_weight=case_count
        )
        
        edge_count += 1
        if edge_count >= top_n:
            break
    
    return graph


def generate_graph_visualization(graph, output_path):
    """
    Generate a PNG visualization of the graph using Graphviz.
    
    Args:
        graph: VersatileDigraph instance
        output_path: Path to save the output (without extension)
    
    Returns:
        Path to the generated PNG file
    """
    # Ensure output directory exists
    os.makedirs(os.path.dirname(output_path) if os.path.dirname(output_path) else '.', exist_ok=True)
    
    # Render the graph
    graph.plot_graph(filename=output_path, view=False)
    
    return output_path + ".png"


def get_graph_metrics(graph):
    """
    Calculate network metrics using VersatileDigraph methods.
    
    Returns dict with:
        - node_count: Total nodes
        - edge_count: Total edges
        - top_out_degree: Nodes with highest out-degree (most lawsuits filed)
        - top_in_degree: Nodes with highest in-degree (most sued)
    """
    nodes = graph.get_nodes()
    
    # Calculate degrees for all nodes
    node_degrees = []
    for node in nodes:
        try:
            out_deg = graph.out_degree(node)
            in_deg = graph.in_degree(node)
            node_degrees.append({
                'name': node,
                'out_degree': out_deg,
                'in_degree': in_deg,
                'total_degree': out_deg + in_deg
            })
        except KeyError:
            continue
    
    # Sort by degrees
    top_out = sorted(node_degrees, key=lambda x: x['out_degree'], reverse=True)[:10]
    top_in = sorted(node_degrees, key=lambda x: x['in_degree'], reverse=True)[:10]
    
    # Count edges
    edge_count = sum(len(graph._out_edges.get(n, {})) for n in nodes)
    
    return {
        'node_count': len(nodes),
        'edge_count': edge_count,
        'top_out_degree': [{'name': n['name'], 'count': n['out_degree']} for n in top_out],
        'top_in_degree': [{'name': n['name'], 'count': n['in_degree']} for n in top_in]
    }


def main():
    """Main execution"""
    print("Loading AI HTR Output...")
    with open("datasets/AI_HTR_Output.json", "r", encoding="utf-8") as f:
        ai_data = json.load(f)
    
    print(f"Analyzing {len(ai_data.get('cases', []))} cases...")
    individuals, counties, litigation_edges = analyze_network(ai_data)
    
    print(f"Found {len(individuals)} unique individuals")
    print(f"Found {len(counties)} unique counties")
    print(f"Found {len(litigation_edges)} litigation edges")
    
    print("Generating statistics JSON...")
    stats = generate_stats_json(individuals, counties, litigation_edges)
    
    # ============================================
    # Build VersatileDigraph Litigation Network
    # ============================================
    print("\nBuilding VersatileDigraph litigation network...")
    litigation_graph = build_litigation_digraph(
        litigation_edges, 
        individuals,
        top_n=30,  # Top 30 edges for cleaner visualization
        exclude_crown=True  # Exclude Crown for more interesting private litigation patterns
    )
    
    # Get graph metrics
    print("Calculating graph metrics...")
    graph_metrics = get_graph_metrics(litigation_graph)
    print(f"  Nodes in graph: {graph_metrics['node_count']}")
    print(f"  Edges in graph: {graph_metrics['edge_count']}")
    
    # Add graph metrics to stats
    stats['graph_metrics'] = graph_metrics
    
    # Generate static visualization
    print("Generating Graphviz visualization...")
    graph_output_path = "webapp/static/litigation_network"
    png_path = generate_graph_visualization(litigation_graph, graph_output_path)
    print(f"  Graph image saved to: {png_path}")
    
    # Save output
    output_path = "datasets/network_stats.json"
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(stats, f, indent=2, ensure_ascii=False)
    
    print(f"\nNetwork statistics saved to {output_path}")
    
    # Print summary
    print("\n" + "="*50)
    print("NETWORK ANALYSIS SUMMARY")
    print("="*50)
    print(f"Total Individuals: {stats['summary']['total_individuals']}")
    print(f"Total Counties: {stats['summary']['total_counties']}")
    print(f"Total Cases: {stats['summary']['total_cases']}")
    print(f"Crown Cases: {stats['summary']['crown_cases']}")
    print(f"Litigation Edges: {stats['summary']['total_litigation_edges']}")
    
    print("\nTop 5 Litigants (by total cases):")
    for i, l in enumerate(stats['top_litigants'][:5], 1):
        print(f"  {i}. {l['name']}: {l['total_cases']} cases (P:{l['as_plaintiff']}, D:{l['as_defendant']})")
    
    print("\nTop 5 Counties (by case count):")
    for i, c in enumerate(stats['counties'][:5], 1):
        print(f"  {i}. {c['county']}: {c['case_count']} cases")
    
    print("\nVersatileDigraph Network (Top Out-Degree - Most Lawsuits Filed):")
    for i, n in enumerate(graph_metrics['top_out_degree'][:5], 1):
        print(f"  {i}. {n['name']}: {n['count']} lawsuits filed")
    
    print("\nVersatileDigraph Network (Top In-Degree - Most Sued):")
    for i, n in enumerate(graph_metrics['top_in_degree'][:5], 1):
        print(f"  {i}. {n['name']}: {n['count']} times sued")


if __name__ == "__main__":
    main()


